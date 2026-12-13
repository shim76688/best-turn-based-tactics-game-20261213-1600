// Bannerfall hand-in: copy game/ and screenshots/ to the output directory
// and write dossier.json with the kit library. Node 22 standard library only.
import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

function copyTree(name: string): void {
  const from = join(repoRoot, name);
  const to = join(outputDir, name);
  if (!existsSync(from)) throw new Error(`missing ${name}/ in repository`);
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
}

const shots = readdirSync(join(repoRoot, 'screenshots')).filter(n => /\.(png|jpe?g)$/i.test(n)).sort();
if (shots.length < 3 || shots.length > 4) throw new Error(`expected 3-4 screenshots, found ${shots.length}`);
mkdirSync(outputDir, { recursive: true });
copyTree('game');
copyTree('screenshots');
const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
});
writeFileSync(join(outputDir, 'dossier.json'), dossier);
console.log(`bannerfall: wrote game/, screenshots/ and dossier.json (${dossier.length} bytes) to ${outputDir}`);
