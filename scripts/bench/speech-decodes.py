import argparse
import json
import sys
import time
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "plugin" / "estudio" / "scripts"))
import transcrever

MODES = {
    "seq5": {"batch": None, "beam": 5},
    "seq1": {"batch": None, "beam": 1},
    "batch16": {"batch": 16, "beam": 5},
    "batch16g": {"batch": 16, "beam": 1},
}


def decode(model, pipeline, audio, language, mode):
    options = {"language": language, "word_timestamps": True, "vad_filter": True, "beam_size": mode["beam"]}
    if mode["batch"]:
        options = {**options, "batch_size": mode["batch"], "vad_parameters": {"min_silence_duration_ms": transcrever.VAD_PAUSE_MS}}
    segments, _ = (pipeline if mode["batch"] else model).transcribe(str(audio), **options)
    return [{"w": w.word.strip(), "s": round(w.start, 3), "e": round(w.end, 3)} for segment in segments for w in (segment.words or [])]


def main() -> None:
    ap = argparse.ArgumentParser(description="Decode audio with named faster-whisper settings, one palavras.json for each audio and setting.")
    ap.add_argument("modelos", type=Path)
    ap.add_argument("saida", type=Path)
    ap.add_argument("audios", nargs="+", type=Path)
    ap.add_argument("--modelo", default=transcrever.DEFAULT_MODEL)
    ap.add_argument("--idioma", default="pt")
    ap.add_argument("--dispositivo", choices=["cuda", "cpu"], default="cuda")
    ap.add_argument("--modos", default=",".join(MODES), help=f"comma-separated, from {', '.join(MODES)}")
    args = ap.parse_args()
    modes = args.modos.split(",")
    unknown = [name for name in modes if name not in MODES]
    if unknown:
        ap.error(f"unknown mode {', '.join(unknown)}")

    transcrever.load_nvidia_libraries()
    from faster_whisper import BatchedInferencePipeline, WhisperModel

    placement = {"device": "cuda", "compute_type": "float16"} if args.dispositivo == "cuda" else {"device": "cpu", "compute_type": "int8", "cpu_threads": transcrever.processor_threads()}
    model = WhisperModel(str(args.modelos / args.modelo), **placement)
    pipeline = BatchedInferencePipeline(model)
    for audio in args.audios:
        folder = args.saida / audio.stem
        folder.mkdir(parents=True, exist_ok=True)
        for name in modes:
            started = time.time()
            words = decode(model, pipeline, audio, args.idioma, MODES[name])
            (folder / f"{name}.json").write_text(json.dumps(words, ensure_ascii=False, indent=1), encoding="utf-8")
            print(json.dumps({"audio": audio.name, "modo": name, "segundos": round(time.time() - started, 2), "palavras": len(words)}), flush=True)


if __name__ == "__main__":
    main()
