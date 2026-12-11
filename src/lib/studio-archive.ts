export type StudioZipFile = { name: string; data: Uint8Array };

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const MAX_TOTAL_BYTES = 50 * 1024 * 1024;
const MAX_ARCHIVE_FILES = 81;
const MAX_SCENE_BYTES = 2 * 1024 * 1024;
const MAX_ASSET_BYTES = 10 * 1024 * 1024;

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[index] = value >>> 0;
  }
  return table;
})();

export function studioZipCrc32(data: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function isSafeStudioZipName(name: string) {
  return name === 'scene.json' || /^assets\/[0-9a-f-]{36}\.glb$/i.test(name);
}

function checkFiles(files: StudioZipFile[]) {
  if (!Array.isArray(files) || files.length < 1 || files.length > MAX_ARCHIVE_FILES) {
    throw new Error('Archiv obsahuje nepovolený počet souborů.');
  }
  let total = 0;
  const names = new Set<string>();
  for (const file of files) {
    if (!isSafeStudioZipName(file.name) || names.has(file.name)) throw new Error('Archiv obsahuje nepovolenou nebo duplicitní cestu.');
    if (!(file.data instanceof Uint8Array)) throw new Error('Archiv obsahuje neplatná binární data.');
    const limit = file.name === 'scene.json' ? MAX_SCENE_BYTES : MAX_ASSET_BYTES;
    if (file.data.byteLength > limit) throw new Error('Soubor v archivu překračuje povolenou velikost.');
    total += file.data.byteLength;
    names.add(file.name);
  }
  if (!names.has('scene.json')) throw new Error('Archiv neobsahuje scene.json.');
  if (total > MAX_TOTAL_BYTES) throw new Error('Archiv překračuje limit 50 MB.');
}

export function encodeStudioZip(files: StudioZipFile[]): Uint8Array {
  checkFiles(files);
  const localRecords: Uint8Array[] = [];
  const centralRecords: Uint8Array[] = [];
  let localOffset = 0;
  let centralSize = 0;

  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = file.data;
    const crc = studioZipCrc32(data);
    const local = new Uint8Array(30 + name.length + data.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0, true);
    localView.setUint16(8, 0, true);
    localView.setUint16(10, 0, true);
    localView.setUint16(12, 0x0021, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, data.length, true);
    localView.setUint32(22, data.length, true);
    localView.setUint16(26, name.length, true);
    localView.setUint16(28, 0, true);
    local.set(name, 30);
    local.set(data, 30 + name.length);
    localRecords.push(local);

    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(12, 0, true);
    centralView.setUint16(14, 0x0021, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, data.length, true);
    centralView.setUint32(24, data.length, true);
    centralView.setUint16(28, name.length, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(42, localOffset, true);
    central.set(name, 46);
    centralRecords.push(central);

    localOffset += local.length;
    centralSize += central.length;
  }

  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(4, 0, true);
  endView.setUint16(6, 0, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, localOffset, true);
  endView.setUint16(20, 0, true);

  const result = new Uint8Array(localOffset + centralSize + end.length);
  let offset = 0;
  for (const record of localRecords) { result.set(record, offset); offset += record.length; }
  for (const record of centralRecords) { result.set(record, offset); offset += record.length; }
  result.set(end, offset);
  return result;
}

export function decodeStudioZip(archive: Uint8Array): Map<string, Uint8Array> {
  if (!(archive instanceof Uint8Array) || archive.byteLength < 22 || archive.byteLength > MAX_TOTAL_BYTES + 1024 * 1024) {
    throw new Error('Archiv je poškozený nebo překračuje limit 50 MB.');
  }
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  const minimum = Math.max(0, archive.byteLength - 65_557);
  let endOffset = -1;
  for (let offset = archive.byteLength - 22; offset >= minimum; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) { endOffset = offset; break; }
  }
  if (endOffset < 0) throw new Error('ZIP nemá platný koncový záznam.');
  const diskNumber = view.getUint16(endOffset + 4, true);
  const centralDisk = view.getUint16(endOffset + 6, true);
  const diskCount = view.getUint16(endOffset + 8, true);
  const fileCount = view.getUint16(endOffset + 10, true);
  const centralSize = view.getUint32(endOffset + 12, true);
  const centralOffset = view.getUint32(endOffset + 16, true);
  const commentLength = view.getUint16(endOffset + 20, true);
  if (diskNumber !== 0 || centralDisk !== 0 || diskCount !== fileCount || commentLength !== archive.byteLength - endOffset - 22) {
    throw new Error('Vícesvazkový nebo poškozený ZIP není podporován.');
  }
  if (fileCount < 1 || fileCount > MAX_ARCHIVE_FILES || centralOffset + centralSize !== endOffset) {
    throw new Error('ZIP obsahuje neplatný seznam souborů.');
  }

  const files = new Map<string, Uint8Array>();
  let cursor = centralOffset;
  let totalBytes = 0;
  for (let index = 0; index < fileCount; index += 1) {
    if (cursor + 46 > endOffset || view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error('Centrální adresář ZIP je poškozený.');
    }
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const crc = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const noteLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const recordEnd = cursor + 46 + nameLength + extraLength + noteLength;
    if (recordEnd > endOffset || flags !== 0 || method !== 0 || compressedSize !== uncompressedSize) {
      throw new Error('ZIP používá nepodporované kódování nebo je poškozený.');
    }
    const name = decoder.decode(archive.subarray(cursor + 46, cursor + 46 + nameLength));
    if (!isSafeStudioZipName(name) || files.has(name)) throw new Error('Archiv obsahuje nepovolenou cestu nebo duplicitní soubor.');
    const limit = name === 'scene.json' ? MAX_SCENE_BYTES : MAX_ASSET_BYTES;
    if (uncompressedSize > limit) throw new Error('Soubor v archivu překračuje povolenou velikost.');
    if (localOffset + 30 > centralOffset || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error('Lokální záznam ZIP je poškozený.');
    }
    const localFlags = view.getUint16(localOffset + 6, true);
    const localMethod = view.getUint16(localOffset + 8, true);
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
    if (localFlags !== 0 || localMethod !== 0 || dataOffset + uncompressedSize > centralOffset) {
      throw new Error('Data v archivu jsou poškozená.');
    }
    const localName = decoder.decode(archive.subarray(localOffset + 30, localOffset + 30 + localNameLength));
    if (localName !== name) throw new Error('Názvy ZIP záznamu si neodpovídají.');
    const data = archive.slice(dataOffset, dataOffset + uncompressedSize);
    if (studioZipCrc32(data) !== crc) throw new Error('Kontrolní součet souboru v archivu nesouhlasí.');
    files.set(name, data);
    totalBytes += data.byteLength;
    if (totalBytes > MAX_TOTAL_BYTES) throw new Error('Archiv překračuje limit 50 MB.');
    cursor = recordEnd;
  }
  if (cursor !== endOffset || !files.has('scene.json')) throw new Error('Archiv neobsahuje úplný seznam a scénu.');
  return files;
}
