import zlib from 'node:zlib';

const LOCAL_HEADER_SIGNATURE = 0x04034b50;
const CENTRAL_HEADER_SIGNATURE = 0x02014b50;
const END_OF_ARCHIVE_SIGNATURE = 0x06054b50;
const VERSION_NEEDED = 20;
const STORED_WITHOUT_COMPRESSION = 0;
const DOS_DATE_1980_01_01 = 0x21;
const LOCAL_HEADER_BYTES = 30;
const CENTRAL_HEADER_BYTES = 46;
const END_OF_ARCHIVE_BYTES = 22;

function localHeader(nameBytes, data) {
  const header = Buffer.alloc(LOCAL_HEADER_BYTES);
  header.writeUInt32LE(LOCAL_HEADER_SIGNATURE, 0);
  header.writeUInt16LE(VERSION_NEEDED, 4);
  header.writeUInt16LE(STORED_WITHOUT_COMPRESSION, 8);
  header.writeUInt16LE(DOS_DATE_1980_01_01, 12);
  header.writeUInt32LE(zlib.crc32(data), 14);
  header.writeUInt32LE(data.length, 18);
  header.writeUInt32LE(data.length, 22);
  header.writeUInt16LE(nameBytes.length, 26);
  return header;
}

function centralHeader(nameBytes, data, localOffset) {
  const header = Buffer.alloc(CENTRAL_HEADER_BYTES);
  header.writeUInt32LE(CENTRAL_HEADER_SIGNATURE, 0);
  header.writeUInt16LE(VERSION_NEEDED, 4);
  header.writeUInt16LE(VERSION_NEEDED, 6);
  header.writeUInt16LE(STORED_WITHOUT_COMPRESSION, 10);
  header.writeUInt16LE(DOS_DATE_1980_01_01, 14);
  header.writeUInt32LE(zlib.crc32(data), 16);
  header.writeUInt32LE(data.length, 20);
  header.writeUInt32LE(data.length, 24);
  header.writeUInt16LE(nameBytes.length, 28);
  header.writeUInt32LE(localOffset, 42);
  return header;
}

export function storedZip(contents) {
  const body = [];
  const directory = [];
  let offset = 0;
  for (const [name, text] of Object.entries(contents)) {
    const nameBytes = Buffer.from(name);
    const data = Buffer.from(text);
    directory.push(centralHeader(nameBytes, data, offset), nameBytes);
    const entry = [localHeader(nameBytes, data), nameBytes, data];
    body.push(...entry);
    offset += entry.reduce((total, part) => total + part.length, 0);
  }
  const directoryBytes = Buffer.concat(directory);
  const end = Buffer.alloc(END_OF_ARCHIVE_BYTES);
  end.writeUInt32LE(END_OF_ARCHIVE_SIGNATURE, 0);
  end.writeUInt16LE(Object.keys(contents).length, 8);
  end.writeUInt16LE(Object.keys(contents).length, 10);
  end.writeUInt32LE(directoryBytes.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...body, directoryBytes, end]);
}
