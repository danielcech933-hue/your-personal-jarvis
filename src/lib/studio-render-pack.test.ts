import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { encodeStudioRenderPackZip, studioRenderPackCrc32 } from "./studio-render-pack";

function sampleGlb() {
  const data = new Uint8Array(12);
  const view = new DataView(data.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, data.byteLength, true);
  return data;
}

function readZipNames(zip: Uint8Array) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let end = -1;
  for (let offset = zip.byteLength - 22; offset >= 0; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) { end = offset; break; }
  }
  assert.notEqual(end, -1);
  const count = view.getUint16(end + 10, true);
  let cursor = view.getUint32(end + 16, true);
  const names: string[] = [];
  for (let index = 0; index < count; index += 1) {
    assert.equal(view.getUint32(cursor, true), 0x02014b50);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    names.push(new TextDecoder().decode(zip.subarray(cursor + 46, cursor + 46 + nameLength)));
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return names;
}

describe("ROOM AI STUDIO Blender render pack", () => {
  test("creates a valid ZIP containing the GLB, Cycles script and instructions", () => {
    const zip = encodeStudioRenderPackZip(sampleGlb());
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    assert.equal(view.getUint32(0, true), 0x04034b50);
    assert.deepEqual(readZipNames(zip), [
      "room.glb",
      "render_room_cycles.py",
      "render_room_cycles.bat",
      "README.txt",
    ]);
  });

  test("uses the standard CRC32 checksum", () => {
    assert.equal(studioRenderPackCrc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  });

  test("rejects a malformed GLB header", () => {
    assert.throws(() => encodeStudioRenderPackZip(new Uint8Array(12)), /GLB 2.0/);
  });

  test("rejects GLB payloads above the export safety limit", () => {
    const oversized = new Uint8Array(100 * 1024 * 1024 + 1);
    assert.throws(() => encodeStudioRenderPackZip(oversized), /do 100 MB/);
  });
});
