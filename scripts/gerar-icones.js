// Gera os ícones PNG do app (sem bibliotecas): fundo verde + caminhão baú branco.
const fs = require("fs"), zlib = require("zlib"), path = require("path");
const VERDE = [15, 81, 50], BRANCO = [255, 255, 255], ESCURO = [23, 33, 28], AMARELO = [245, 164, 0];
function crc32(buf) { let c, crc = 0xffffffff; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xffffffff) >>> 0; }
function chunk(tipo, dados) { const len = Buffer.alloc(4); len.writeUInt32BE(dados.length); const td = Buffer.concat([Buffer.from(tipo), dados]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); }
function png(N, cantos) {
  const px = (x, y) => {
    const u = x / N, v = y / N;
    // cantos arredondados (fora = transparente)
    if (cantos) { const r = 0.2, cx = Math.min(Math.max(u, r), 1 - r), cy = Math.min(Math.max(v, r), 1 - r); if ((u - cx) ** 2 + (v - cy) ** 2 > r * r) return [0, 0, 0, 0]; }
    // caminhão (coordenadas 0..1), centralizado e dentro da zona segura
    const roda = (cx) => (u - cx) ** 2 + (v - 0.66) ** 2;
    if (roda(0.33) < 0.0049 || roda(0.70) < 0.0049) return (roda(0.33) < 0.0012 || roda(0.70) < 0.0012) ? [...BRANCO, 255] : [...ESCURO, 255];
    if (u > 0.40 && u < 0.80 && v > 0.30 && v < 0.62) return [...BRANCO, 255];              // baú
    if (u > 0.20 && u < 0.38 && v > 0.40 && v < 0.62) {                                      // cabine
      if (u > 0.235 && u < 0.33 && v > 0.43 && v < 0.51) return [...VERDE, 255];            // vidro
      return [...BRANCO, 255];
    }
    if (u > 0.20 && u < 0.80 && v > 0.62 && v < 0.645) return [...BRANCO, 255];             // chassi
    if (u > 0.43 && u < 0.77 && v > 0.555 && v < 0.575) return [...AMARELO, 255];           // faixa
    return [...VERDE, 255];
  };
  const linhas = [];
  for (let y = 0; y < N; y++) { const l = Buffer.alloc(1 + N * 4); for (let x = 0; x < N; x++) { const c = px(x + 0.5, y + 0.5); l.set(c, 1 + x * 4); } linhas.push(l); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(N, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(Buffer.concat(linhas))), chunk("IEND", Buffer.alloc(0))]);
}
const dir = path.join(__dirname, "..", "app", "icons");
fs.writeFileSync(path.join(dir, "icone-192.png"), png(192, true));
fs.writeFileSync(path.join(dir, "icone-512.png"), png(512, true));
fs.writeFileSync(path.join(dir, "icone-maskable-512.png"), png(512, false));
console.log("ícones gerados em", dir);
