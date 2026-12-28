import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, basename, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { foleyCues } from './src/shared/physics.js';

process.chdir(dirname(fileURLToPath(import.meta.url)));

const { values: opt } = parseArgs({
  options: {
    script: { type: 'string' },
    force: { type: 'boolean' },
  },
});

const film = JSON.parse(readFileSync('film.json', 'utf8').replace(/^\uFEFF/, ''));
const outDir = resolve('out/bakes');
mkdirSync(outDir, { recursive: true });

let scripts = [];
if (opt.script) {
  const path = resolve(opt.script);
  if (!existsSync(path)) throw Error('Bake script not found: ' + path);
  scripts = [path];
} else if (existsSync('src/bakes')) {
  scripts = readdirSync('src/bakes')
    .filter((f) => /\.(m?js)$/.test(f))
    .sort()
    .map((f) => resolve('src/bakes', f));
}

if (!scripts.length) {
  console.log(
    'No bake scripts found. Place modules exporting bake({ film, force, outDir }) in src/bakes/ or pass --script path/to/bake.mjs.',
  );
  process.exit(0);
}

for (const script of scripts) {
  const name = basename(script, extname(script));
  const mod = await import(pathToFileURL(script).href);
  if (typeof mod.bake !== 'function')
    throw Error('Bake script must export async function bake({ film, force, outDir }): ' + script);
  console.log('Baking', name);
  const result = await mod.bake({ film, force: !!opt.force, outDir });
  if (result?.events?.length) {
    const cues = foleyCues(result.events, { fps: film.fps });
    const foleyPath = join(outDir, name + '.foley.json');
    writeFileSync(foleyPath, JSON.stringify(cues, null, 2));
    console.log('Wrote', cues.length, 'foley cues to', foleyPath);
  }
  console.log('Finished bake', name);
}
