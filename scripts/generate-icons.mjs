// Gera os icones PNG do IA-JARVES em todas as densidades Android.
//
// Por que gerar no build? O icone adaptativo (Android 8+) e vetor XML em
// res/drawable*, mas aparelhos antigos (API 24-25) usam os PNGs legados de
// res/mipmap-*. Gerando aqui, o APK nunca volta a sair com o icone padrao
// do Capacitor, mesmo que os PNGs do repositorio sejam os antigos.
//
// Desenho (canvas logico 108x108, igual ao vetor adaptativo):
// fundo azul-marinho escuro, anel azul da "bola de voz" e barras de som
// brancas no centro. Sem dependencias: PNG escrito com zlib do Node.
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

const root = process.cwd();
const resDir = resolve(root, 'android/app/src/main/res');

// densidade -> [icone legado px, foreground adaptativo px]
const DENSITIES = {
  mdpi: [48, 108],
  hdpi: [72, 162],
  xhdpi: [96, 216],
  xxhdpi: [144, 324],
  xxxhdpi: [192, 432],
};

const BARS = [
  { x: 41.5, half: 8, color: [186, 230, 253] },
  { x: 49.5, half: 14, color: [255, 255, 255] },
  { x: 57.5, half: 18, color: [255, 255, 255] },
  { x: 65.5, half: 11, color: [186, 230, 253] },
];

function blend(dst, src, alpha) {
  for (let i = 0; i < 3; i++) dst[i] = Math.round(src[i] * alpha + dst[i] * (1 - alpha));
  dst[3] = Math.round(255 * alpha + dst[3] * (1 - alpha));
  return dst;
}

// Cor de um ponto (x,y) no canvas 108x108. mode: 'square' | 'round' | 'foreground'
function sample(x, y, mode) {
  const dx = x - 54;
  const dy = y - 54;
  const dist = Math.hypot(dx, dy);
  let px = [0, 0, 0, 0];

  if (mode !== 'foreground') {
    // Mascara: quadrado arredondado (legado) ou circulo (round).
    let inside;
    if (mode === 'round') {
      inside = dist <= 54;
    } else {
      const qx = Math.max(Math.abs(dx) - 32, 0);
      const qy = Math.max(Math.abs(dy) - 32, 0);
      inside = Math.hypot(qx, qy) <= 22;
    }
    if (!inside) return px;
    // Fundo: gradiente vertical azul-marinho + brilho radial no centro.
    const t = y / 108;
    px = [
      Math.round(13 + (7 - 13) * t),
      Math.round(24 + (13 - 24) * t),
      Math.round(48 + (24 - 48) * t),
      255,
    ];
    const glow = Math.max(0, 1 - dist / 46);
    blend(px, [37, 99, 235], glow * glow * 0.45);
  }

  // No icone legado o desenho e maior; no foreground adaptativo ele fica
  // dentro da zona segura (centro 66x66 de 108).
  const s = mode === 'foreground' ? 1 : 1.28;
  const lx = 54 + dx / s;
  const ly = 54 + dy / s;
  const ld = Math.hypot(lx - 54, ly - 54);

  // Anel externo azul e anel interno suave.
  if (Math.abs(ld - 27) <= 2.75) blend(px, [56, 189, 248], 1);
  else if (Math.abs(ld - 20.5) <= 1) blend(px, [37, 99, 235], mode === 'foreground' ? 0.85 : 0.55);

  // Barras de som (segmentos verticais com pontas redondas).
  for (const bar of BARS) {
    const cy = Math.max(54 - bar.half, Math.min(54 + bar.half, ly));
    if (Math.hypot(lx - bar.x, ly - cy) <= 2.5) blend(px, bar.color, 1);
  }
  return px;
}

function render(size, mode) {
  const SS = 3; // supersampling para bordas suaves
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let j = 0; j < size; j++) {
    const row = j * (size * 4 + 1);
    raw[row] = 0; // filtro PNG: none
    for (let i = 0; i < size; i++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = ((i + (sx + 0.5) / SS) / size) * 108;
          const y = ((j + (sy + 0.5) / SS) / size) * 108;
          const [pr, pg, pb, pa] = sample(x, y, mode);
          // Acumula premultiplicado para a borda transparente nao escurecer.
          r += (pr * pa) / 255; g += (pg * pa) / 255; b += (pb * pa) / 255; a += pa;
        }
      }
      const n = SS * SS;
      const alpha = a / n;
      const o = row + 1 + i * 4;
      raw[o] = alpha > 0 ? Math.round((r / n) * (255 / alpha)) : 0;
      raw[o + 1] = alpha > 0 ? Math.round((g / n) * (255 / alpha)) : 0;
      raw[o + 2] = alpha > 0 ? Math.round((b / n) * (255 / alpha)) : 0;
      raw[o + 3] = Math.round(alpha);
    }
  }
  return png(size, size, raw);
}

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(width, height, raw) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export async function generateIcons() {
  for (const [density, [legacy, foreground]] of Object.entries(DENSITIES)) {
    const dir = resolve(resDir, `mipmap-${density}`);
    await mkdir(dir, { recursive: true });
    await writeFile(resolve(dir, 'ic_launcher.png'), render(legacy, 'square'));
    await writeFile(resolve(dir, 'ic_launcher_round.png'), render(legacy, 'round'));
    await writeFile(resolve(dir, 'ic_launcher_foreground.png'), render(foreground, 'foreground'));
  }
  console.log('Icones IA-JARVES gerados em todas as densidades (mdpi a xxxhdpi).');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await generateIcons();
}
