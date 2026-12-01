#!/usr/bin/env python3
from __future__ import annotations

import sys

sys.dont_write_bytecode = True

import argparse
import json
import wave
from pathlib import Path

DEFAULT_MODEL = "vosk-model-small-pt-0.3"
MODEL_LANGUAGE = "pt"
SAMPLE_RATE = 16000
EXIT_MODEL_NOT_PREPARED = 3
ACOUSTIC_MODEL_LOCATIONS = ("final.mdl", "am/final.mdl")
CHUNK_FRAMES = 4000


def model_prepared(folder: Path) -> bool:
    return any((folder / name).is_file() for name in ACOUSTIC_MODEL_LOCATIONS)


def not_prepared(reason: str) -> None:
    print(f"o segundo ouvinte da Prova ainda não está preparado: {reason}. Nada foi transcrito nem escrito.", file=sys.stderr)
    sys.exit(EXIT_MODEL_NOT_PREPARED)


def recognized_words(audio: Path, folder: Path) -> list[dict]:
    try:
        from vosk import KaldiRecognizer, Model, SetLogLevel
    except ImportError:
        not_prepared("o pacote vosk não está instalado neste Python")
    SetLogLevel(-1)
    recognizer = KaldiRecognizer(Model(str(folder)), SAMPLE_RATE)
    recognizer.SetWords(True)
    words: list[dict] = []

    def collect(result: str) -> None:
        for word in json.loads(result).get("result", []):
            words.append({"w": word["word"], "s": round(word["start"], 3), "e": round(word["end"], 3)})

    with wave.open(str(audio), "rb") as source:
        if (source.getnchannels(), source.getframerate(), source.getsampwidth()) != (1, SAMPLE_RATE, 2):
            raise SystemExit(f"o áudio precisa ser WAV mono de {SAMPLE_RATE} Hz com 16 bits: {audio}")
        while chunk := source.readframes(CHUNK_FRAMES):
            if recognizer.AcceptWaveform(chunk):
                collect(recognizer.Result())
    collect(recognizer.FinalResult())
    return words


def main() -> None:
    parser = argparse.ArgumentParser(description="Word-timed local transcription with Vosk, the independent second listener of the Prova.")
    parser.add_argument("audio", type=Path)
    parser.add_argument("saida", type=Path)
    parser.add_argument("--modelos", type=Path, required=True)
    parser.add_argument("--idioma", default=MODEL_LANGUAGE)
    parser.add_argument("--modelo", default=DEFAULT_MODEL)
    args = parser.parse_args()
    if args.idioma != MODEL_LANGUAGE:
        parser.error(f"the model {args.modelo} hears Portuguese only, not {args.idioma}")
    if not args.audio.is_file():
        parser.error(f"audio not found: {args.audio}")

    folder = args.modelos / args.modelo
    if not model_prepared(folder):
        not_prepared(f"o modelo {args.modelo} não está em {folder}")

    words = recognized_words(args.audio, folder)
    args.saida.mkdir(parents=True, exist_ok=True)
    (args.saida / "palavras.json").write_text(json.dumps(words, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps({"palavras": len(words), "modelo": args.modelo, "saida": str(args.saida)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
