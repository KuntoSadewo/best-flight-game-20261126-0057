// Kestrel Run — hand-in program (Node 22, standard library only).
//
// The game itself is the static site in game/ (game/index.html and the ES
// modules under game/src/, no build step, no network). This program hands it
// in: it copies game/ and screenshots/ from beside this file into the output
// directory and writes dossier.json there with buildDossier from
// vendor/makefun-game.ts, the kit's library, byte for byte what the scorer
// rebuilds and compares.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play the game locally with `node serve.ts`, then open http://localhost:8080.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
// Empty the output directory without ever removing it: in the grader
// /output is a mount point, and removing the directory itself would fail
// the run. Clearing its contents first means a second run over a dirty
// directory writes exactly the bytes a run into a fresh one does.
for (const entry of readdirSync(out)) {
  rmSync(join(out, entry), { recursive: true, force: true });
}
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The caps are the scorer's own (the kit's gate values): only text_max_bytes
// shapes the dossier bytes; the rest make this program refuse an entry the
// scorer would refuse — more than 4 screenshots or one over 256 KiB, more
// than 993 files or 48 MiB under game/, or a game path over 1,000 bytes.
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  }),
);
