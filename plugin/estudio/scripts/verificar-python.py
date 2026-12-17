#!/usr/bin/env python3
import os
import sys

sys.dont_write_bytecode = True

report_stream = os.fdopen(os.dup(1), "w", encoding="utf-8")
os.dup2(2, 1)

import importlib.util
import json

try:
    from importlib import metadata
except ImportError:
    metadata = None


def location(module):
    try:
        spec = importlib.util.find_spec(module)
    except (ImportError, ValueError):
        return None
    if spec is None:
        return None
    if spec.origin:
        return spec.origin
    folders = list(spec.submodule_search_locations or [])
    return folders[0] if folders else None


def metadata_file(distribution):
    if metadata is None:
        return None
    try:
        files = metadata.distribution(distribution).files or []
    except metadata.PackageNotFoundError:
        return None
    return next((str(file.locate()) for file in files if file.name == "METADATA"), None)


def loads(module):
    try:
        __import__(module)
    except Exception:
        return False
    return True


def probe(modules, distributions, must_load=False):
    places = [location(module) for module in modules]
    if not all(places):
        return False, []
    if must_load and not all(loads(module) for module in modules):
        return False, []
    return True, places + [metadata_file(distribution) for distribution in distributions]


faster_whisper, faster_whisper_files = probe(["faster_whisper"], ["faster-whisper"])
vosk, vosk_files = probe(["vosk"], ["vosk"], must_load=True)
nvidia, nvidia_files = probe(["nvidia.cublas", "nvidia.cudnn"], ["nvidia-cublas-cu12", "nvidia-cudnn-cu12"])
face_runtime, face_runtime_files = probe(["onnxruntime", "numpy"], ["onnxruntime", "numpy"])

report = {
    "fasterWhisper": faster_whisper,
    "vosk": vosk,
    "nvidiaLibraries": nvidia,
    "faceRuntime": face_runtime,
    "files": [file for file in faster_whisper_files + vosk_files + nvidia_files + face_runtime_files if file],
}
json.dump(report, report_stream, indent=0, ensure_ascii=False)
report_stream.write("\n")
report_stream.flush()
