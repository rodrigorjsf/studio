#!/usr/bin/env python3
"""Draws the depth map of each photo a living-photo shot shows: near is white, far is black.

usage: profundidade.py <pedido.json> --modelos <pasta> --ffmpeg <programa>
pedido.json: [{"foto": "<file>", "mapa": "<png to write>"}, ...]. Prints {"feitos": n}.
A photo that cannot be read is named on stderr and gets no map; the others are still drawn.
Exit 3, with nothing written, when the model or its runtime is not on this computer.
"""
from __future__ import annotations

import sys

sys.dont_write_bytecode = True

import argparse
import json
import os
import subprocess
from pathlib import Path

from runtime import configure_stdio, diagnostic

try:
    import numpy
    import onnxruntime
    MISSING_PACKAGE = None
except ImportError as error:
    numpy = onnxruntime = None
    MISSING_PACKAGE = error.name

MODEL_FOLDER = "profundidade"
MODEL_FILE = "model-small.onnx"
EXIT_NOT_PREPARED = 3
MODEL_SIDE = 256
CHANNEL_MEAN = (0.485, 0.456, 0.406)
CHANNEL_DEVIATION = (0.229, 0.224, 0.225)
MAP_LONG_SIDE = 960
# The model answers 256 by 256: a guided filter puts its edges back on the photo's own.
EDGE_RADIUS = 14
EDGE_SOFTNESS = 1e-3
INFERENCE_THREADS = 2


def not_prepared(reason: str) -> None:
    print(f"a profundidade das fotos ainda não está preparada: {reason}. O modelo é baixado uma única "
          "vez, no passo profundidade da Preparação; nada foi escrito.", file=sys.stderr)
    sys.exit(EXIT_NOT_PREPARED)


def open_session(model: Path):
    if not model.is_file():
        not_prepared(f"falta {model}")
    if MISSING_PACKAGE:
        not_prepared(f"falta o pacote {MISSING_PACKAGE}")
    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = min(INFERENCE_THREADS, os.cpu_count() or 1)
    return onnxruntime.InferenceSession(str(model), options, providers=["CPUExecutionProvider"])


class UnreadablePicture(Exception):
    pass


def run_ffmpeg(command: list[str], given: bytes | None = None) -> bytes:
    done = subprocess.run(command, input=given, capture_output=True)
    if done.returncode != 0:
        raise SystemExit(f"ffmpeg could not read or write a picture: {diagnostic(done.stderr)}")
    return done.stdout


def read_photo(command: list[str]) -> bytes:
    try:
        read = run_ffmpeg(command)
    except SystemExit as problem:
        raise UnreadablePicture(str(problem)) from None
    if not read:
        raise UnreadablePicture("ffmpeg found no picture in it")
    return read


def pixels(ffmpeg: str, photo: str, scale: str, pixel_format: str) -> bytes:
    return read_photo([ffmpeg, "-v", "error", "-i", photo, "-vf", f"{scale},format={pixel_format}",
                       "-frames:v", "1", "-f", "rawvideo", "-"])


def gray_photo(ffmpeg: str, photo: str):
    # PGM states its own size, so the photo is measured as ffmpeg shows it, turned by its EXIF.
    fitted = f"scale={MAP_LONG_SIDE}:{MAP_LONG_SIDE}:force_original_aspect_ratio=decrease:flags=area"
    raw = read_photo([ffmpeg, "-v", "error", "-i", photo, "-vf", f"{fitted},format=gray", "-frames:v", "1",
                      "-c:v", "pgm", "-f", "image2pipe", "-"])
    kind, size, _, body = raw.split(b"\n", 3)
    if kind != b"P5":
        raise UnreadablePicture("it could not be read as a picture")
    width, height = (int(side) for side in size.split())
    return numpy.frombuffer(body, numpy.uint8, width * height).reshape(height, width) / 255.0


def box_mean(values, radius: int):
    size = 2 * radius + 1
    for axis in (0, 1):
        padding = [(0, 0), (0, 0)]
        padding[axis] = (radius + 1, radius)
        summed = numpy.cumsum(numpy.pad(values, padding, "edge"), axis=axis)
        after = numpy.take(summed, range(size, summed.shape[axis]), axis=axis)
        before = numpy.take(summed, range(0, summed.shape[axis] - size), axis=axis)
        values = (after - before) / size
    return values


def enlarged(values, height: int, width: int):
    rows = numpy.clip((numpy.arange(height) + 0.5) * values.shape[0] / height - 0.5, 0, values.shape[0] - 1)
    columns = numpy.clip((numpy.arange(width) + 0.5) * values.shape[1] / width - 0.5, 0, values.shape[1] - 1)
    top, left = rows.astype(int), columns.astype(int)
    bottom, right = numpy.minimum(top + 1, values.shape[0] - 1), numpy.minimum(left + 1, values.shape[1] - 1)
    down, across = (rows - top)[:, None], (columns - left)[None, :]
    upper = values[top][:, left] * (1 - across) + values[top][:, right] * across
    lower = values[bottom][:, left] * (1 - across) + values[bottom][:, right] * across
    return upper * (1 - down) + lower * down


def on_photo_edges(depth, gray):
    mean_gray, mean_depth = box_mean(gray, EDGE_RADIUS), box_mean(depth, EDGE_RADIUS)
    shared = box_mean(gray * depth, EDGE_RADIUS) - mean_gray * mean_depth
    spread = box_mean(gray * gray, EDGE_RADIUS) - mean_gray * mean_gray
    slope = shared / (spread + EDGE_SOFTNESS)
    offset = mean_depth - slope * mean_gray
    return numpy.clip(box_mean(slope, EDGE_RADIUS) * gray + box_mean(offset, EDGE_RADIUS), 0, 1)


def depth_of(session, ffmpeg: str, photo: str):
    seen = numpy.frombuffer(pixels(ffmpeg, photo, f"scale={MODEL_SIDE}:{MODEL_SIDE}:flags=bicubic", "rgb24"), numpy.uint8)
    picture = seen.reshape(MODEL_SIDE, MODEL_SIDE, 3) / 255.0
    normal = ((picture - CHANNEL_MEAN) / CHANNEL_DEVIATION).transpose(2, 0, 1)[None].astype(numpy.float32)
    raw = session.run(None, {session.get_inputs()[0].name: normal})[0].squeeze().astype(numpy.float64)
    span = raw.max() - raw.min()
    depth = (raw - raw.min()) / span if span > 0 else numpy.full_like(raw, 0.5)
    gray = gray_photo(ffmpeg, photo)
    return on_photo_edges(enlarged(depth, *gray.shape), gray)


def write_map(ffmpeg: str, depth, target: Path) -> None:
    height, width = depth.shape
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_name(f"{target.name}.{os.getpid()}.partial")
    run_ffmpeg([ffmpeg, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{width}x{height}", "-i", "-",
                "-frames:v", "1", "-c:v", "png", "-f", "image2", str(partial)], (depth * 255).round().astype(numpy.uint8).tobytes())
    os.replace(partial, target)


def main() -> None:
    configure_stdio()
    parser = argparse.ArgumentParser(description="Depth maps for the living photos of a Vídeo.")
    parser.add_argument("pedido")
    parser.add_argument("--modelos", required=True)
    parser.add_argument("--ffmpeg", required=True)
    options = parser.parse_args()
    session = open_session(Path(options.modelos) / MODEL_FOLDER / MODEL_FILE)
    asked = json.loads(Path(options.pedido).read_text(encoding="utf-8"))
    drawn = 0
    for item in asked:
        try:
            depth = depth_of(session, options.ffmpeg, item["foto"])
        except UnreadablePicture as problem:
            print(f"{item['foto']}: {problem}", file=sys.stderr)
            continue
        write_map(options.ffmpeg, depth, Path(item["mapa"]))
        drawn += 1
    print(json.dumps({"feitos": drawn}))


if __name__ == "__main__":
    main()
