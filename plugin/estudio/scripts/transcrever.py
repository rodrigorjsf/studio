#!/usr/bin/env python3
"""Transcribe the Criadora's video locally, with the exact time of every word.

WHAT  Writes two files into the output folder:
        palavras.json   [{"w": word, "s": start, "e": end}, ...], seconds on the video's clock
        transcript.md   one "[MM:SS.mmm] sentence" line per sentence, after a header comment
      and prints one JSON summary: {"palavras", "frases", "duracao", "modelo", "dispositivo", "saida"}.
WHY   Every Palavra-gatilho comes from palavras.json: nothing may appear before it is said.
      faster-whisper runs on her computer, free, with no account or key.
WHEN  The Assistente de edição runs it once per Vídeo during the ingest, on the Master.
HOW   "<python>" transcrever.py "<video>" "<output folder>" --modelos "<plugin data>/modelos"
          [--idioma pt] [--kit "<kit.json>"] [--modelo large-v3-turbo]
      <python> is `tools.python` from the computer check (the Python holding faster-whisper).
      --modelos is the folder the Preparação fills with the speech model (~1.6 GB for
      large-v3-turbo, in the subfolder named after the model). The model is loaded from that
      folder by path and never downloaded: this script never contacts the network. --kit reads
      the Kit de marca's `glossario` (names and brands she says) and hands it to the model as a
      hint for their spelling.
      Exit 0 = done. Exit 2 = usage error. Exit 3 = the model is not prepared: nothing was
      written, and the message names the Preparação (the Diretor offers it again).
"""
from __future__ import annotations

import sys

sys.dont_write_bytecode = True  # never leave __pycache__ inside the installed plugin

import argparse
import importlib.util
import json
import os
import subprocess
from pathlib import Path

DEFAULT_MODEL = "large-v3-turbo"
EXIT_MODEL_NOT_PREPARED = 3
# What faster-whisper cannot load a model without. A folder missing the tokenizer would make it
# fall back to a download, which this script never does; without the vocabulary the engine fails
# with a raw error. The Preparação verifies every file: this only decides "prepared or not".
REQUIRED_MODEL_FILES = ("model.bin", "config.json", "tokenizer.json")
VOCABULARY_FILES = ("vocabulary.json", "vocabulary.txt")  # either spelling, depending on the model
# The graphics card when there is one, the processor otherwise.
DEVICES = [("cuda", "float16"), ("cpu", "int8")]
NVIDIA_LIBRARY_PACKAGES = ("nvidia.cublas", "nvidia.cudnn")
FASTER_WHISPER_DEFAULT_THREADS = 4
LOGICAL_THREADS_PER_CORE = 2
NO_CARD = "none"
HIDDEN_FROM_CUDA = "-1"
NVIDIA_FREE_VRAM_QUERY = ["nvidia-smi", "--query-gpu=memory.free", "--format=csv,noheader,nounits", "-i", "0"]
PROBE_SECONDS = 10
SPEECH_MODEL_VRAM_MB = 2400
VRAM_HEADROOM_MB = 512
VRAM_PER_BATCHED_WINDOW_MB = 150
LEAST_BATCH = 2
MOST_BATCH = 16
VAD_PAUSE_MS = 500
SENTENCE_ENDINGS = (".", "!", "?")
SAMPLING_SEED = 58


def mmss(t: float) -> str:
    return f"{int(t // 60):02d}:{t % 60:06.3f}"


def glossary_prompt(kit: Path | None) -> str | None:
    """The Kit's glossary as a hint sentence, or None when there is none."""
    if kit is None:
        return None
    words = [w for w in json.loads(kit.read_text(encoding="utf-8")).get("glossario", []) if isinstance(w, str) and w.strip()]
    return f"Glossário: {', '.join(words)}." if words else None


def model_prepared(folder: Path) -> bool:
    return (all((folder / name).is_file() for name in REQUIRED_MODEL_FILES)
            and any((folder / name).is_file() for name in VOCABULARY_FILES))


def nvidia_library_folders() -> list[Path]:
    folders = []
    for package in NVIDIA_LIBRARY_PACKAGES:
        try:
            spec = importlib.util.find_spec(package)
        except ModuleNotFoundError:
            continue
        locations = spec.submodule_search_locations if spec else None
        for root in locations or []:
            folders += [Path(root) / sub for sub in ("lib", "bin") if (Path(root) / sub).is_dir()]
    return folders


def load_nvidia_libraries() -> None:
    folders = nvidia_library_folders()
    if os.name == "nt":
        for folder in folders:
            os.add_dll_directory(str(folder))
        os.environ["PATH"] = os.pathsep.join([*map(str, folders), os.environ.get("PATH", "")])
        return
    import ctypes

    pending = sorted(library for folder in folders for library in folder.glob("lib*.so*"))
    while pending:
        unresolved = []
        for library in pending:
            try:
                ctypes.CDLL(str(library), mode=ctypes.RTLD_GLOBAL)
            except OSError:
                unresolved.append(library)
        if len(unresolved) == len(pending):
            return
        pending = unresolved


def processor_threads() -> int:
    logical = os.cpu_count() or FASTER_WHISPER_DEFAULT_THREADS
    return max(FASTER_WHISPER_DEFAULT_THREADS, logical // LOGICAL_THREADS_PER_CORE)


def free_vram_mb() -> int | None:
    stated = os.environ.get("ESTUDIO_FREE_VRAM_MB", "").strip()
    if stated == NO_CARD or os.environ.get("CUDA_VISIBLE_DEVICES") == HIDDEN_FROM_CUDA:
        return None
    if stated.isdigit():
        return int(stated)
    try:
        answer = subprocess.run(NVIDIA_FREE_VRAM_QUERY, capture_output=True, text=True, timeout=PROBE_SECONDS)
    except (OSError, subprocess.SubprocessError):
        return None
    first = answer.stdout.strip().split("\n")[0].strip() if answer.returncode == 0 else ""
    return int(first) if first.isdigit() else None


def batch_size_for(free_mb: int | None) -> int | None:
    if free_mb is None:
        return None
    windows = (free_mb - SPEECH_MODEL_VRAM_MB - VRAM_HEADROOM_MB) // VRAM_PER_BATCHED_WINDOW_MB
    return min(MOST_BATCH, windows) if windows >= LEAST_BATCH else None


def decoding_modes(device: str, sequential: bool) -> list[int | None]:
    batch = None if sequential or device != "cuda" else batch_size_for(free_vram_mb())
    return [batch, None] if batch else [None]


def decode_each(model, videos: list[Path], language: str, prompt: str | None, batch: int | None):
    import ctranslate2

    options = {"language": language, "word_timestamps": True, "vad_filter": True, "initial_prompt": prompt}
    decoder = model
    if batch:
        from faster_whisper import BatchedInferencePipeline

        decoder = BatchedInferencePipeline(model)
        options = {**options, "batch_size": batch, "vad_parameters": {"min_silence_duration_ms": VAD_PAUSE_MS}}
    heard = []
    for video in videos:
        ctranslate2.set_random_seed(SAMPLING_SEED)
        segments, info = decoder.transcribe(str(video), **options)
        heard.append((list(segments), info))
    return heard


def transcribe(videos: list[Path], language: str, folder: Path, prompt: str | None, sequential: bool = False):
    load_nvidia_libraries()
    from faster_whisper import WhisperModel  # imported here: a usage error needs no model

    errors = []
    for device, compute in DEVICES:
        threads = processor_threads() if device == "cpu" else None
        options = {"cpu_threads": threads} if threads else {}
        modes = decoding_modes(device, sequential)
        try:
            model = WhisperModel(str(folder), device=device, compute_type=compute, **options)
            for batch in modes:
                try:
                    return decode_each(model, videos, language, prompt, batch), device, threads, batch
                except Exception as err:  # noqa: BLE001
                    if batch is None:
                        raise
                    errors.append(f"{device} (batched): {err}")
        except Exception as err:  # noqa: BLE001 — try the next device, report all at the end
            errors.append(f"{device}: {err}")
    raise SystemExit("a transcrição falhou:\n" + "\n".join(errors))


def line_of(words) -> tuple[float, str]:
    return words[0].start, "".join(word.word for word in words).strip()


def sentences_of(segments, batched: bool) -> list[tuple[float, str]]:
    if not batched:
        return [(segment.start, segment.text.strip()) for segment in segments]
    sentences = []
    for segment in segments:
        if not segment.words:
            sentences.append((segment.start, segment.text.strip()))
            continue
        pending = []
        for word in segment.words:
            pending.append(word)
            if word.word.rstrip().endswith(SENTENCE_ENDINGS):
                sentences.append(line_of(pending))
                pending = []
        if pending:
            sentences.append(line_of(pending))
    return sentences


def main() -> None:
    ap = argparse.ArgumentParser(description="Word-timed local transcription (faster-whisper).")
    ap.add_argument("video", type=Path)
    ap.add_argument("saida", type=Path)
    ap.add_argument("--modelos", type=Path, required=True)
    ap.add_argument("--idioma", default="pt")
    ap.add_argument("--kit", type=Path)
    ap.add_argument("--modelo", default=DEFAULT_MODEL)
    ap.add_argument("--sequencial", action="store_true",
                    help="decode one 30-second window at a time even on a graphics card with room to decode in batches")
    ap.add_argument("--outro-video", nargs=2, action="append", default=[], type=Path, metavar=("VIDEO", "SAIDA"),
                    help="one more video heard by the same load of the model, with its own output folder and summary line")
    args = ap.parse_args()
    jobs = [(args.video, args.saida), *map(tuple, args.outro_video)]
    for video, _ in jobs:
        if not video.is_file():
            ap.error(f"video not found: {video}")

    folder = args.modelos / args.modelo
    if not model_prepared(folder):
        print(f'o modelo de fala "{args.modelo}" ainda não está preparado em {folder}. '
              "Ele é baixado uma única vez, na Preparação do computador; nada foi transcrito nem escrito.",
              file=sys.stderr)
        sys.exit(EXIT_MODEL_NOT_PREPARED)

    heard, device, threads, batch = transcribe(
        [video for video, _ in jobs], args.idioma, folder, glossary_prompt(args.kit), args.sequencial)
    for (_, saida), (segments, info) in zip(jobs, heard):
        saida.mkdir(parents=True, exist_ok=True)
        words = [{"w": w.word.strip(), "s": round(w.start, 3), "e": round(w.end, 3)}
                 for segment in segments for w in (segment.words or [])]
        (saida / "palavras.json").write_text(json.dumps(words, ensure_ascii=False, indent=1), encoding="utf-8")
        lines = [f"<!-- {args.modelo} | {device} | {info.duration:.3f}s -->"]
        sentences = sentences_of(segments, bool(batch))
        lines += [f"[{mmss(start)}] {text}" for start, text in sentences]
        (saida / "transcript.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
        summary = {"palavras": len(words), "frases": len(sentences), "duracao": round(info.duration, 3),
                   "modelo": args.modelo, "dispositivo": device}
        if threads:
            summary["threads"] = threads
        if batch:
            summary["lote"] = batch
        print(json.dumps({**summary, "saida": str(saida)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
