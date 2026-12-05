// Crea dist-desktop/Finanze-win32-x64 e, se c'è NSIS (makensis), il file di installazione.
import { packager } from '@electron/packager';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import pngToIco from 'png-to-ico';

// Versione di Electron incorporata nel programma (scaricata e verificata dal packager).
const ELECTRON = '45.6.1';
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const out = resolve('dist-desktop');
const stage = mkdtempSync(join(tmpdir(), 'finanze-'));
cpSync('dist', join(stage, 'dist'), { recursive: true, filter: (src) => !src.endsWith('sw.js') });
for (const file of ['main.cjs', 'handler.cjs']) cpSync(join('desktop', file), join(stage, file));
writeFileSync(join(stage, 'package.json'), JSON.stringify({ name: 'finanze', productName: 'Finanze', version, main: 'main.cjs' }));

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const icon = join(out, 'icon.ico');
writeFileSync(icon, await pngToIco(resolve('public/icon-512.png')));
const [appDir] = await packager({
  dir: stage, out, name: 'Finanze', platform: 'win32', arch: 'x64', asar: true, icon,
  electronVersion: ELECTRON,
  win32metadata: { ProductName: 'Finanze', FileDescription: 'Finanze' },
});
rmSync(stage, { recursive: true, force: true });
// Delle lingue del motore servono solo italiano e inglese.
for (const file of readdirSync(join(appDir, 'locales'))) {
  if (!/^(it|en-US)\.pak$/.test(file)) rmSync(join(appDir, 'locales', file));
}

if (spawnSync('makensis', ['-VERSION']).status === 0) {
  const setup = join(out, `Finanze-Setup-${version}.exe`);
  execFileSync('makensis', ['-V2', `-DVERSION=${version}`, `-DOUTFILE=${setup}`, `-DAPPDIR=${appDir}`, `-DICON=${icon}`, 'desktop/installer.nsi'], { stdio: 'inherit' });
  console.log(`Installazione: ${setup}`);
} else console.log(`Programma (senza installazione): ${join(appDir, 'Finanze.exe')}`);
