// MOCHI GRAND PRIX entry packager.
// Copies the offline game/ build and screenshots/ sitting beside this
// file into the output directory (MAKEFUN_OUTPUT_DIR, default
// /output), then writes dossier.json there with the vendored make.fun
// library so the scorer sees exactly the bytes we ship.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
for (const dir of ['game', 'screenshots']) {
  const src = join(here, dir);
  if (!existsSync(src)) {
    console.error(`missing ${dir}/ beside main.ts`);
    process.exit(1);
  }
  cpSync(src, join(out, dir), { recursive: true });
}

// Gate caps: text_max_bytes shapes the dossier; the rest refuse an
// entry the scorer would refuse anyway (4 screenshots, 256 KiB each).
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
};
const dossier = buildDossier(out, caps);
writeFileSync(join(out, 'dossier.json'), dossier);
console.log(`dossier.json written to ${join(out, 'dossier.json')} ` +
            `(${dossier.length} bytes)`);
