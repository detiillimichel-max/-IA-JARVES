import { cp, mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { generateIcons } from './generate-icons.mjs';

const root = process.cwd();
const output = resolve(root, 'www');

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

for (const file of ['index.html', 'manifest.webmanifest', 'sw.js']) {
  await cp(resolve(root, file), resolve(output, file));
}

await cp(resolve(root, 'assets'), resolve(output, 'assets'), {
  recursive: true
});

// Icones Android (todas as densidades) gerados a cada build para o APK
// nunca sair com o icone padrao do Capacitor.
await generateIcons();

console.log('PWA copiada para ./www sem alterar os arquivos originais.');
