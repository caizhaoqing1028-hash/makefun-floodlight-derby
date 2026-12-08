// Floodlight Derby — the make.fun hand-in program (Node 22, standard library only).
// It copies the game (game/, static files with three.js vendored as a .min.js) and the
// screenshots (screenshots/, taken by tools/take-shots.mjs from the game's own ?shot= scenes)
// to the output directory, then writes dossier.json with the kit's buildDossier, unchanged.
// The output directory is /output in the grader; MAKEFUN_OUTPUT_DIR overrides it locally:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repo = fileURLToPath(new URL('.', import.meta.url));
const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps for this competition (RULES.txt, "The gate").
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Copy one top-level folder of the repository into the output, whole. */
function copyFolder(name: string): void {
  const from = join(repo, name);
  if (!existsSync(from)) throw new Error(`main.ts: ${name}/ is missing from the repository`);
  cpSync(from, join(output, name), { recursive: true });
}

/** A short line per screenshot, so a local run shows what goes before the judge. */
function describeScreenshots(): string[] {
  const dir = join(output, 'screenshots');
  return readdirSync(dir)
    .filter((name) => !name.startsWith('.'))
    .sort()
    .map((name, i) => `  ${i === 0 ? 'cover' : `shot ${i + 1}`}: ${name} (${statSync(join(dir, name)).size.toLocaleString('en-US')} bytes)`);
}

mkdirSync(output, { recursive: true });
copyFolder('game');
copyFolder('screenshots');

try {
  writeFileSync(join(output, 'dossier.json'), buildDossier(output, caps));
  if (process.env.MAKEFUN_OUTPUT_DIR) {
    console.log(`main.ts: wrote ${output}/dossier.json`);
    for (const line of describeScreenshots()) console.log(line);
  }
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
