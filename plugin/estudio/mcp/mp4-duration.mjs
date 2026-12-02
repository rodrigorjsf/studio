import fs from 'node:fs';

const BOX_HEADER_BYTES = 16;
const MOVIE_HEADER_BYTES = 32;
const SHORT_BOX_HEADER = 8;
const LARGE_BOX_MARKER = 1;
const WHOLE_FILE_MARKER = 0;

function boxAt(descriptor, offset, end) {
  const header = Buffer.alloc(BOX_HEADER_BYTES);
  const read = fs.readSync(descriptor, header, 0, BOX_HEADER_BYTES, offset);
  if (read < SHORT_BOX_HEADER) return null;
  let size = header.readUInt32BE(0);
  let headerBytes = SHORT_BOX_HEADER;
  if (size === LARGE_BOX_MARKER && read >= BOX_HEADER_BYTES) {
    size = Number(header.readBigUInt64BE(8));
    headerBytes = BOX_HEADER_BYTES;
  } else if (size === WHOLE_FILE_MARKER) {
    size = end - offset;
  }
  if (size < headerBytes || offset + size > end) return null;
  return { type: header.toString('latin1', 4, 8), start: offset + headerBytes, end: offset + size };
}

function findBox(descriptor, type, from, to) {
  let offset = from;
  while (offset < to) {
    const box = boxAt(descriptor, offset, to);
    if (!box) return null;
    if (box.type === type) return box;
    offset = box.end;
  }
  return null;
}

export function mp4DurationSeconds(file) {
  const descriptor = fs.openSync(file, 'r');
  try {
    const { size } = fs.fstatSync(descriptor);
    const movie = findBox(descriptor, 'moov', 0, size);
    const header = movie && findBox(descriptor, 'mvhd', movie.start, movie.end);
    if (!header) return null;
    const body = Buffer.alloc(MOVIE_HEADER_BYTES);
    fs.readSync(descriptor, body, 0, MOVIE_HEADER_BYTES, header.start);
    const longForm = body[0] === 1;
    const timescale = body.readUInt32BE(longForm ? 20 : 12);
    const duration = longForm ? Number(body.readBigUInt64BE(24)) : body.readUInt32BE(16);
    return timescale > 0 && duration > 0 ? duration / timescale : null;
  } finally {
    fs.closeSync(descriptor);
  }
}
