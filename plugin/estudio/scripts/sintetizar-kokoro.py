#!/usr/bin/env python3
from __future__ import annotations

import sys

sys.dont_write_bytecode = True

import argparse
import json
from pathlib import Path

BOUNDARY_TOKEN = 0
SPEED = 1.0
PCM_PEAK = 32767
EXIT_NOTHING_TO_SAY = 3
EXIT_TOO_MANY_TOKENS = 4


def print_espeak_paths() -> None:
    import espeakng_loader

    print(json.dumps({"library": espeakng_loader.get_library_path(), "data": espeakng_loader.get_data_path()}))


def speak(model: Path, vector: Path, threads: int) -> None:
    import numpy
    import onnxruntime

    phonemes = sys.stdin.buffer.read().decode("utf-8")
    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = threads
    session = onnxruntime.InferenceSession(str(model), options, providers=["CPUExecutionProvider"])
    vocabulary = json.loads(session.get_modelmeta().custom_metadata_map["kokoro_config"])["vocab"]
    tokens = [vocabulary[symbol] for symbol in phonemes if symbol in vocabulary]
    if not tokens:
        print("nenhum fonema que o modelo conheça: nada a falar", file=sys.stderr)
        sys.exit(EXIT_NOTHING_TO_SAY)
    styles = numpy.load(vector)
    if len(tokens) > len(styles):
        print(f"{len(tokens)} fonemas passam dos {len(styles)} que o modelo aceita: o texto precisa ser dividido antes", file=sys.stderr)
        sys.exit(EXIT_TOO_MANY_TOKENS)
    waveform = session.run(None, {
        "input_ids": numpy.array([[BOUNDARY_TOKEN, *tokens, BOUNDARY_TOKEN]], dtype=numpy.int64),
        "style": styles[len(tokens) - 1],
        "speed": numpy.array([SPEED], dtype=numpy.float32),
    })[0]
    samples = numpy.rint(numpy.clip(waveform, -1.0, 1.0) * PCM_PEAK).astype("<i2")
    sys.stdout.buffer.write(samples.tobytes())
    sys.stdout.buffer.flush()


def main() -> None:
    parser = argparse.ArgumentParser(description="Free offline voice: Kokoro on onnxruntime, for the Estúdio's narrate tool.")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("caminhos-do-espeak", help="prints the espeak-ng library and data paths the phonemizer needs")
    speaking = commands.add_parser("falar", help="reads phonemes on stdin and writes 24 kHz mono 16-bit PCM on stdout")
    speaking.add_argument("--modelo", type=Path, required=True)
    speaking.add_argument("--vetor", type=Path, required=True)
    speaking.add_argument("--threads", type=int, required=True)
    arguments = parser.parse_args()
    if arguments.command == "caminhos-do-espeak":
        print_espeak_paths()
    else:
        speak(arguments.modelo, arguments.vetor, arguments.threads)


main()
