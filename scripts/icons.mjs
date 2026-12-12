// Gera os ícones PNG do PWA a partir de public/favicon.svg
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';

const svg = await readFile(new URL('../public/favicon.svg', import.meta.url));
const out = (f) => new URL(`../public/icons/${f}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

await sharp(svg).resize(192, 192).png().toFile(decodeURIComponent(out('icon-192.png')));
await sharp(svg).resize(512, 512).png().toFile(decodeURIComponent(out('icon-512.png')));
// maskable e apple: fundo cheio (sem cantos arredondados) e desenho com margem de segurança
const full = await sharp(svg).resize(360, 360).png().toBuffer();
for (const [f, size, inner] of [['icon-maskable-512.png', 512, 360], ['apple-touch-icon.png', 180, 140]]) {
  const img = inner === 360 ? full : await sharp(svg).resize(inner, inner).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: '#b3121b' } })
    .composite([{ input: img, gravity: 'center' }]).png().toFile(decodeURIComponent(out(f)));
}
console.log('ícones gerados');
