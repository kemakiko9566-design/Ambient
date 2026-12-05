import fs from 'node:fs';
import zlib from 'node:zlib';
const size = 256, rows = Buffer.alloc((size * 4 + 1) * size);
for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
  const index = y * (size * 4 + 1) + 1 + x * 4;
  const inside = Math.hypot(Math.max(0, Math.abs(x - 127.5) - 72), Math.max(0, Math.abs(y - 127.5) - 72)) < 44;
  const bars = [[65, 28], [96, 51], [127, 76], [158, 45], [189, 23]];
  const ink = bars.some(([cx, height]) => Math.hypot(Math.max(0, Math.abs(x - cx) - 3), Math.max(0, Math.abs(y - 128) - height)) < 5);
  rows[index] = ink ? 167 : 18; rows[index + 1] = ink ? 139 : 18; rows[index + 2] = ink ? 250 : 24; rows[index + 3] = inside ? 255 : 0;
}
function crc(buffer) { let value = 0xffffffff; for (const byte of buffer) { value ^= byte; for (let i = 0; i < 8; i++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0); } return (value ^ 0xffffffff) >>> 0; }
function chunk(type, data) { const name = Buffer.from(type), length = Buffer.alloc(4), checksum = Buffer.alloc(4); length.writeUInt32BE(data.length); checksum.writeUInt32BE(crc(Buffer.concat([name, data]))); return Buffer.concat([length, name, data, checksum]); }
const header = Buffer.alloc(13); header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = 6;
const png = Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
fs.mkdirSync('src-tauri/icons', { recursive: true }); fs.writeFileSync('src-tauri/icons/source.png', png);
