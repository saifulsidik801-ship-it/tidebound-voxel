// main.ts — TIDEBOUND kit entry point: builds the dossier into out/dossier.json.
import { buildDossier } from './vendor/makefun-game.ts';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const GAME_NAME = 'TIDEBOUND';
const GAME_DESCRIPTION = 'A voxel archipelago survival game where the tide is the clock: collect 12 sunstones from chests on the tidal flats before the water comes back.';

const root = process.cwd();
const outDir = join(root, 'out');
const outFile = join(outDir, 'dossier.json');

// The kit returns the dossier as canonical UTF-8 JSON bytes.
const bytes = buildDossier(root, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});

// Re-stringify with 2-space indentation for a readable on-disk dossier.
const dossier = JSON.parse(new TextDecoder().decode(bytes));
const json = JSON.stringify(dossier, null, 2);
mkdirSync(outDir, { recursive: true });
writeFileSync(outFile, json);

// The dossier's Game block reports its entry count as "Totals: N files and directories".
const countMatch = /Totals: (\d+) files and directories/.exec(dossier.text);
const gameFileCount = countMatch ? countMatch[1] : 'unknown';
console.log(`${GAME_NAME}: ${GAME_DESCRIPTION}`);
console.log(`Wrote ${outFile} (${Buffer.byteLength(json)} bytes); game file count: ${gameFileCount}`);
