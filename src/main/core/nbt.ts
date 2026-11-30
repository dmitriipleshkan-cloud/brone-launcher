// A minimal reader of Minecraft's NBT (level.dat is gzip + big-endian NBT). Read-only; enough for a world's name and dates.
import zlib from 'node:zlib';

export type Nbt = number | bigint | string | Nbt[] | { [k: string]: Nbt } | Int8Array | Int32Array | BigInt64Array;

export function parseNbt(buf: Buffer): { [k: string]: Nbt } {
  const data = buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf) : buf;
  let o = 0;
  const need = (n: number) => { if (o + n > data.length) throw new Error('NBT обрывается'); };
  const u8 = () => { need(1); return data.readUInt8(o++); };
  const i16 = () => { need(2); const v = data.readInt16BE(o); o += 2; return v; };
  const i32 = () => { need(4); const v = data.readInt32BE(o); o += 4; return v; };
  const s = () => { const n = data.readUInt16BE((need(2), o)); o += 2; need(n); const v = data.toString('utf8', o, o + n); o += n; return v; };
  const payload = (t: number, depth: number): Nbt => {
    if (depth > 64) throw new Error('NBT слишком глубокий');
    switch (t) {
      case 1: { need(1); const v = data.readInt8(o); o += 1; return v; }
      case 2: return i16();
      case 3: return i32();
      case 4: { need(8); const v = data.readBigInt64BE(o); o += 8; return v; }
      case 5: { need(4); const v = data.readFloatBE(o); o += 4; return v; }
      case 6: { need(8); const v = data.readDoubleBE(o); o += 8; return v; }
      case 7: { const n = i32(); need(n); const v = new Int8Array(data.subarray(o, o + n)); o += n; return v; }
      case 8: return s();
      case 9: { const et = u8(); const n = i32(); if (n < 0 || n > 1e7) throw new Error('NBT: странный список'); const a: Nbt[] = []; for (let i = 0; i < n; i++) a.push(payload(et, depth + 1)); return a; }
      case 10: { const obj: { [k: string]: Nbt } = {}; for (;;) { const ct = u8(); if (ct === 0) break; const k = s(); obj[k] = payload(ct, depth + 1); } return obj; }
      case 11: { const n = i32(); need(n * 4); const v = new Int32Array(n); for (let i = 0; i < n; i++) v[i] = data.readInt32BE(o + i * 4); o += n * 4; return v; }
      case 12: { const n = i32(); need(n * 8); const v = new BigInt64Array(n); for (let i = 0; i < n; i++) v[i] = data.readBigInt64BE(o + i * 8); o += n * 8; return v; }
      default: throw new Error(`NBT: неизвестный тип ${t}`);
    }
  };
  const t = u8();
  if (t !== 10) throw new Error('NBT: корень не compound');
  s();
  return payload(10, 0) as { [k: string]: Nbt };
}
