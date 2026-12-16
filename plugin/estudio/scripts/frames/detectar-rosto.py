#!/usr/bin/env python3
from __future__ import annotations

import sys

sys.dont_write_bytecode = True

import argparse
import json
import math
import os
import struct
import subprocess
import tempfile
from pathlib import Path
from typing import NamedTuple

from runtime import configure_stdio

try:
    import numpy
    import onnxruntime
    MISSING_PACKAGE = None
except ImportError as error:
    numpy = onnxruntime = None
    MISSING_PACKAGE = error.name

MODEL_FOLDER = "rosto"
MODEL_FILE = "face_detection_yunet_2026may.onnx"
EXIT_NOT_PREPARED = 3
STRIDES = (8, 16, 32)
STRIDE_MULTIPLE = 32
FIRST_LONG_SIDE = 640
SECOND_PASS_SHRINK = 2
DETECTION_FLOOR = 0.3
LOW_CONFIDENCE = 0.85
OVERLAP_LIMIT = 0.3
INFERENCE_THREADS = 2
HEAD_GROWTH = {"sides": 0.14, "top": 0.23, "bottom": 0.06}
THUMBNAIL_WIDTH = 200
JPEG_HEADER_BYTES = 65536
JPEG_SIZE_MARKERS = frozenset(range(0xC0, 0xD0)) - {0xC4, 0xC8, 0xCC}
MEASUREMENTS_FILE = "medicoes.json"
SHEET_NAME = "folha-de-contato"
SHEET_LONG_SIDE = 1568
SHEET_GAP = 4
LABEL_HEIGHT = 14
LEAST_CELL_WIDTH = 64
BOX_COLOR = (80, 220, 80)
UNION_COLOR = (0, 220, 255)
REVIEW_COLOR = (255, 0, 255)
GAP_COLOR = (32, 32, 32)
LABEL_INK = (255, 255, 255)
GLYPHS = {
    "0": "111101101101111", "1": "010110010010111", "2": "111001111100111", "3": "111001111001111",
    "4": "101101111001001", "5": "111100111001111", "6": "111100111101111", "7": "111001001001001",
    "8": "111101111101111", "9": "111101111001111", "%": "101001010100101", ".": "000000000000010",
    " ": "000000000000000",
}
REVIEW_REASONS = {"no-face": "sem-rosto", "low": "confianca-baixa", "several": "varios-rostos"}


class Face(NamedTuple):
    score: float
    x: float
    y: float
    width: float
    height: float


def not_prepared(reason: str) -> None:
    print(f"o detector de rosto ainda não está preparado: {reason}. Ele é baixado uma única vez, na "
          "Preparação do computador (passo rosto); nada foi medido nem escrito.", file=sys.stderr)
    sys.exit(EXIT_NOT_PREPARED)


def open_session(model: Path):
    if not model.is_file():
        not_prepared(f"falta {model}")
    if MISSING_PACKAGE:
        not_prepared(f"falta o pacote {MISSING_PACKAGE}")
    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = min(INFERENCE_THREADS, os.cpu_count() or 1)
    return onnxruntime.InferenceSession(str(model), options, providers=["CPUExecutionProvider"])


def jpeg_size(path: Path) -> tuple[int, int]:
    with open(path, "rb") as handle:
        head = handle.read(JPEG_HEADER_BYTES)
    offset = 2
    while offset + 9 <= len(head) and head[offset] == 0xFF:
        marker = head[offset + 1]
        if marker in JPEG_SIZE_MARKERS:
            height, width = struct.unpack(">HH", head[offset + 5:offset + 9])
            return width, height
        offset += 2 + struct.unpack(">H", head[offset + 2:offset + 4])[0]
    raise SystemExit(f"{path} is not a JPEG whose size can be read")


def frame_files(samples_file: Path, samples: dict) -> list[Path]:
    files = []
    for frame in samples["frames"]:
        recorded = Path(frame["path"])
        beside = samples_file.parent / recorded.name
        found = recorded if recorded.is_file() else beside if beside.is_file() else None
        if found is None:
            raise SystemExit(f"frame not found: {recorded}")
        files.append(found.resolve())
    return files


def decoded_frames(ffmpeg: str, files: list[Path], width: int, height: int):
    with tempfile.TemporaryDirectory(prefix="detectar-rosto-") as folder:
        listing = Path(folder) / "quadros.txt"
        listing.write_text("".join("file '" + file.as_posix().replace("'", "'\\''") + "'\n" for file in files),
                           encoding="utf-8")
        command = [ffmpeg, "-v", "error", "-f", "concat", "-safe", "0", "-i", str(listing),
                   "-vf", f"scale={width}:{height}:flags=bicubic", "-fps_mode", "passthrough",
                   "-f", "rawvideo", "-pix_fmt", "bgr24", "-"]
        process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        size = width * height * 3
        count = 0
        try:
            while len(raw := process.stdout.read(size)) == size:
                count += 1
                yield numpy.frombuffer(raw, numpy.uint8).reshape(height, width, 3)
        finally:
            process.stdout.close()
            if process.poll() is None:
                process.kill()
            errors = process.stderr.read().decode("utf-8", errors="replace").strip()
            process.stderr.close()
            process.wait()
    if process.returncode != 0 or count != len(files):
        raise SystemExit(f"ffmpeg decoded {count} of {len(files)} frames: {errors[-1500:]}")


def shrink(image, width: int, height: int):
    rows = numpy.linspace(0, image.shape[0], height + 1).astype(int)
    columns = numpy.linspace(0, image.shape[1], width + 1).astype(int)
    by_row = numpy.add.reduceat(image, rows[:-1], axis=0, dtype=numpy.float32) / numpy.diff(rows)[:, None, None]
    by_column = numpy.add.reduceat(by_row, columns[:-1], axis=1) / numpy.diff(columns)[None, :, None]
    return by_column.astype(numpy.uint8)


def candidates(session, image) -> tuple[list[Face], float]:
    height = -(-image.shape[0] // STRIDE_MULTIPLE) * STRIDE_MULTIPLE
    width = -(-image.shape[1] // STRIDE_MULTIPLE) * STRIDE_MULTIPLE
    padded = numpy.zeros((height, width, 3), numpy.uint8)
    padded[:image.shape[0], :image.shape[1]] = image
    names = [output.name for output in session.get_outputs()]
    answer = dict(zip(names, session.run(None, {"input": padded.transpose(2, 0, 1)[None].astype(numpy.float32)})))
    found, best = [], 0.0
    for stride in STRIDES:
        columns = width // stride
        score = numpy.sqrt(numpy.clip(answer[f"cls_{stride}"][0, :, 0], 0, 1) * numpy.clip(answer[f"obj_{stride}"][0, :, 0], 0, 1))
        best = max(best, float(score.max()))
        box = answer[f"bbox_{stride}"][0]
        for cell in numpy.nonzero(score >= DETECTION_FLOOR)[0]:
            box_width = math.exp(box[cell, 2]) * stride
            box_height = math.exp(box[cell, 3]) * stride
            left = ((cell % columns) + box[cell, 0]) * stride - box_width / 2
            top = ((cell // columns) + box[cell, 1]) * stride - box_height / 2
            found.append(Face(float(score[cell]), left / image.shape[1], top / image.shape[0],
                              box_width / image.shape[1], box_height / image.shape[0]))
    return found, best


def overlap(first: Face, second: Face) -> float:
    across = max(0.0, min(first.x + first.width, second.x + second.width) - max(first.x, second.x))
    down = max(0.0, min(first.y + first.height, second.y + second.height) - max(first.y, second.y))
    shared = across * down
    joined = first.width * first.height + second.width * second.height - shared
    return shared / joined if joined > 0 else 0.0


def strongest_faces(found: list[Face]) -> list[Face]:
    kept = []
    for face in sorted((face for face in found if face.score >= DETECTION_FLOOR), reverse=True):
        if all(overlap(face, other) <= OVERLAP_LIMIT for other in kept):
            kept.append(face)
    return kept


def faces_and_best_score(session, image) -> tuple[list[Face], float]:
    found, best = candidates(session, image)
    if best < LOW_CONFIDENCE:
        smaller = shrink(image, max(1, image.shape[1] // SECOND_PASS_SHRINK), max(1, image.shape[0] // SECOND_PASS_SHRINK))
        more, best_smaller = candidates(session, smaller)
        found, best = found + more, max(best, best_smaller)
    return strongest_faces(found), best


def box_from_edges(left: float, top: float, right: float, bottom: float) -> dict:
    left, top, right, bottom = (round(value, 4) for value in (left, top, right, bottom))
    return {"x": left, "y": top, "largura": round(right - left, 4), "altura": round(bottom - top, 4)}


def head_of(face: Face) -> dict:
    return box_from_edges(
        max(0.0, face.x - HEAD_GROWTH["sides"] * face.width),
        max(0.0, face.y - HEAD_GROWTH["top"] * face.height),
        min(1.0, face.x + face.width + HEAD_GROWTH["sides"] * face.width),
        min(1.0, face.y + face.height + HEAD_GROWTH["bottom"] * face.height))


def union_of(boxes: list[dict]) -> dict | None:
    if not boxes:
        return None
    return box_from_edges(min(box["x"] for box in boxes), min(box["y"] for box in boxes),
                          max(box["x"] + box["largura"] for box in boxes), max(box["y"] + box["altura"] for box in boxes))


def measure_frame(session, image) -> tuple[dict | None, float, str | None]:
    faces, best = faces_and_best_score(session, image)
    if not faces:
        return None, best, REVIEW_REASONS["no-face"]
    confident = [face for face in faces if face.score >= LOW_CONFIDENCE]
    reason = REVIEW_REASONS["low"] if faces[0].score < LOW_CONFIDENCE else REVIEW_REASONS["several"] if len(confident) > 1 else None
    return head_of(faces[0]), faces[0].score, reason


def paint_rectangle(sheet, left: int, top: int, right: int, bottom: int, color, thickness: int = 2) -> None:
    height, width = sheet.shape[:2]
    left, right = max(0, left), min(width, right)
    top, bottom = max(0, top), min(height, bottom)
    if right <= left or bottom <= top:
        return
    sheet[top:min(bottom, top + thickness), left:right] = color
    sheet[max(top, bottom - thickness):bottom, left:right] = color
    sheet[top:bottom, left:min(right, left + thickness)] = color
    sheet[top:bottom, max(left, right - thickness):right] = color


def paint_text(sheet, text: str, left: int, top: int, scale: int, color) -> None:
    for position, character in enumerate(text):
        glyph = GLYPHS.get(character, GLYPHS[" "])
        for row in range(5):
            for column in range(3):
                if glyph[row * 3 + column] == "1":
                    x = left + (position * 4 + column) * scale
                    y = top + row * scale
                    sheet[y:y + scale, x:x + scale] = color


def sheet_layout(count: int, cell_aspect: float, width_cap: int) -> tuple[int, int]:
    best = (1, 0)
    for columns in range(1, count + 1):
        cell_width = (SHEET_LONG_SIDE - SHEET_GAP * (columns + 1)) // columns
        cell_width = min(cell_width, width_cap)
        rows = -(-count // columns)
        cell_height = int(cell_width * cell_aspect) + LABEL_HEIGHT
        if cell_width > 0 and rows * (cell_height + SHEET_GAP) + SHEET_GAP <= SHEET_LONG_SIDE and cell_width > best[1]:
            best = (columns, cell_width)
    return best


def frames_per_sheet(count: int, cell_aspect: float, width_cap: int) -> int:
    _, cell_width = sheet_layout(count, cell_aspect, width_cap)
    if cell_width >= LEAST_CELL_WIDTH or cell_width >= width_cap:
        return count
    columns = (SHEET_LONG_SIDE - SHEET_GAP) // (LEAST_CELL_WIDTH + SHEET_GAP)
    rows = (SHEET_LONG_SIDE - SHEET_GAP) // (int(LEAST_CELL_WIDTH * cell_aspect) + LABEL_HEIGHT + SHEET_GAP)
    return columns * rows


def build_sheet(thumbnails, entries, union: dict | None, review: set[int]):
    cell_aspect = thumbnails[0].shape[0] / thumbnails[0].shape[1]
    columns, cell_width = sheet_layout(len(thumbnails), cell_aspect, thumbnails[0].shape[1])
    cell_height = int(cell_width * cell_aspect)
    rows = -(-len(thumbnails) // columns)
    width = (columns * (cell_width + SHEET_GAP) + SHEET_GAP) // 2 * 2
    height = (rows * (cell_height + LABEL_HEIGHT + SHEET_GAP) + SHEET_GAP) // 2 * 2
    sheet = numpy.full((height, width, 3), GAP_COLOR, numpy.uint8)
    for index, (thumbnail, entry) in enumerate(zip(thumbnails, entries)):
        left = SHEET_GAP + (index % columns) * (cell_width + SHEET_GAP)
        top = SHEET_GAP + (index // columns) * (cell_height + LABEL_HEIGHT + SHEET_GAP)
        picture_top = top + LABEL_HEIGHT
        sheet[picture_top:picture_top + cell_height, left:left + cell_width] = shrink(thumbnail, cell_width, cell_height)
        flagged = entry["index"] in review
        sheet[top:picture_top, left:left + cell_width] = REVIEW_COLOR if flagged else GAP_COLOR
        confidence = entry["confianca"]
        text = f"{entry['label']} {round(confidence * 100)}%"
        scale = 2 if len(text) * 4 * 2 <= cell_width else 1
        paint_text(sheet, text, left + 2, top + (LABEL_HEIGHT - 5 * scale) // 2, scale, LABEL_INK)
        for box, color in ((union, UNION_COLOR), (entry["rosto"], BOX_COLOR)):
            if box is not None:
                paint_rectangle(sheet, left + round(box["x"] * cell_width), picture_top + round(box["y"] * cell_height),
                                left + round((box["x"] + box["largura"]) * cell_width),
                                picture_top + round((box["y"] + box["altura"]) * cell_height), color, 1 if cell_width < 100 else 2)
        if flagged:
            paint_rectangle(sheet, left, top, left + cell_width, picture_top + cell_height, REVIEW_COLOR)
    return sheet


def write_sheet(ffmpeg: str, sheet, target: Path) -> None:
    height, width = sheet.shape[:2]
    command = [ffmpeg, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{width}x{height}",
               "-i", "-", "-frames:v", "1", "-q:v", "3", str(target)]
    result = subprocess.run(command, input=sheet.tobytes(), capture_output=True)
    if result.returncode != 0:
        raise SystemExit(f"ffmpeg could not write {target}: {result.stderr.decode('utf-8', errors='replace')[-1500:]}")


def time_label(seconds: float) -> str:
    return str(int(seconds)) if float(seconds).is_integer() else f"{seconds:.1f}"


def read_arguments():
    parser = argparse.ArgumentParser(description="Measure the face on every frame the face-zone sampler wrote.")
    parser.add_argument("amostras", type=Path, help="the sampler's JSON (amostras.json) of a face-zone run")
    parser.add_argument("--modelos", type=Path, required=True)
    parser.add_argument("--ffmpeg", required=True)
    parser.add_argument("--saida", type=Path, help="where medicoes.json and the contact sheet go; default: beside amostras.json")
    args = parser.parse_args()
    if not args.amostras.is_file():
        parser.error(f"amostras.json not found: {args.amostras}")
    return args, parser


def frame_sizes(files: list[Path]) -> tuple[int, int, int, int]:
    sizes = {jpeg_size(file) for file in files}
    if len(sizes) != 1:
        raise SystemExit(f"the frames have different sizes: {sorted(sizes)}")
    source_width, source_height = sizes.pop()
    factor = min(1.0, FIRST_LONG_SIDE / max(source_width, source_height))
    width, height = max(1, round(source_width * factor)), max(1, round(source_height * factor))
    thumbnail_width = min(width, THUMBNAIL_WIDTH)
    return width, height, thumbnail_width, max(1, round(height * thumbnail_width / width))


def measure_all(session, args, samples: dict, files: list[Path]) -> tuple[list[dict], list]:
    width, height, thumbnail_width, thumbnail_height = frame_sizes(files)
    entries, thumbnails = [], []
    for index, image in enumerate(decoded_frames(args.ffmpeg, files, width, height)):
        box, confidence, reason = measure_frame(session, image)
        seconds = samples["frames"][index]["timestamp_seconds"]
        entries.append({"index": index, "t": seconds, "rosto": box, "confianca": round(confidence, 3),
                        "motivo": reason, "quadro": str(files[index]), "label": time_label(seconds)})
        thumbnails.append(shrink(image, thumbnail_width, thumbnail_height) if thumbnail_width < width else image.copy())
    return entries, thumbnails


def write_measurements(out: Path, entries: list[dict]) -> None:
    measurements = [{"t": entry["t"], "rosto": entry["rosto"], "confianca": entry["confianca"]} for entry in entries]
    (out / MEASUREMENTS_FILE).write_text("[\n" + ",\n".join(json.dumps(item, ensure_ascii=False) for item in measurements) + "\n]\n",
                                         encoding="utf-8")


def write_sheets(ffmpeg: str, out: Path, entries: list[dict], thumbnails: list) -> list[str]:
    union = union_of([entry["rosto"] for entry in entries if entry["rosto"] is not None])
    review = {entry["index"] for entry in entries if entry["motivo"] is not None}
    for old in out.glob(f"{SHEET_NAME}*.jpg"):
        old.unlink()
    per_sheet = frames_per_sheet(len(entries), thumbnails[0].shape[0] / thumbnails[0].shape[1], thumbnails[0].shape[1])
    pages = max(1, math.ceil(len(entries) / per_sheet))
    page_size = math.ceil(len(entries) / pages)
    sheets = []
    for page in range(pages):
        chunk = slice(page * page_size, (page + 1) * page_size)
        target = out / (f"{SHEET_NAME}.jpg" if pages == 1 else f"{SHEET_NAME}-{page + 1}.jpg")
        write_sheet(ffmpeg, build_sheet(thumbnails[chunk], entries[chunk], union, review), target)
        sheets.append(str(target))
    return sheets


def report_of(out: Path, entries: list[dict], sheets: list[str]) -> dict:
    return {
        "medicoes": str(out / MEASUREMENTS_FILE),
        "folhas": sheets,
        "quadros": len(entries),
        "quadrosComRosto": sum(1 for entry in entries if entry["rosto"] is not None),
        "uniao": union_of([entry["rosto"] for entry in entries if entry["rosto"] is not None]),
        "modelo": MODEL_FILE,
        "limiteDeConfianca": LOW_CONFIDENCE,
        "revisar": [{"t": entry["t"], "motivo": entry["motivo"], "confianca": entry["confianca"], "quadro": entry["quadro"]}
                    for entry in entries if entry["motivo"] is not None],
    }


def main() -> None:
    configure_stdio()
    args, parser = read_arguments()
    samples = json.loads(args.amostras.read_text(encoding="utf-8"))
    if not samples.get("frames"):
        parser.error("amostras.json lists no frames")
    session = open_session(args.modelos / MODEL_FOLDER / MODEL_FILE)
    files = frame_files(args.amostras, samples)
    entries, thumbnails = measure_all(session, args, samples, files)
    out = (args.saida or args.amostras.parent).resolve()
    out.mkdir(parents=True, exist_ok=True)
    write_measurements(out, entries)
    sheets = write_sheets(args.ffmpeg, out, entries, thumbnails)
    print(json.dumps(report_of(out, entries, sheets), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
