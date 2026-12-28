import { existsSync, mkdirSync, cpSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const [, , target, option] = process.argv;
const duel = option === '--duel';
const alpine = option === '--alpine';
const portrait = option === '--portrait';
const dispatch = option === '--dispatch';
const performer = dispatch || option === '--performer';
if (
  !target ||
  target.startsWith('--') ||
  (option !== undefined && !portrait && !performer && !alpine && !duel) ||
  process.argv.length > 4
)
  throw Error(
    'Usage: node create.mjs <new-project-folder> [--portrait|--performer|--dispatch|--alpine|--duel]',
  );
const root = resolve(target);
if (existsSync(root)) throw Error('Choose a new folder. Already exists: ' + root);
const assets = fileURLToPath(new URL('../assets/', import.meta.url));
const template = resolve(assets, 'studio');
const skillRoot = resolve(assets, '..');
if (
  root.toLowerCase() === skillRoot.toLowerCase() ||
  root.toLowerCase().startsWith((skillRoot + sep).toLowerCase())
)
  throw Error('Choose a folder outside the installed skill directory.');
mkdirSync(root, { recursive: true });
cpSync(template, root, {
  recursive: true,
  errorOnExist: true,
  force: false,
  filter: (path) =>
    !/[\\/](node_modules|out|\.git)$/.test(path) &&
    !(
      (portrait || performer || alpine || duel) &&
      /[\\/](audio|film\.json|meadow\.js|valley\.js|pip\.js)$/.test(path)
    ),
});
if (portrait || performer || alpine || duel)
  cpSync(
    resolve(assets, duel ? 'duel' : alpine ? 'alpine' : portrait ? 'portrait' : 'performer'),
    root,
    {
      recursive: true,
      errorOnExist: true,
      force: false,
      filter: (path) => !/[\\/](node_modules|out|models|\.git)$/.test(path),
    },
  );
if (portrait) {
  for (const name of ['media/rin.json', 'media/vale.json'])
    cpSync(resolve(assets, 'duel', name), resolve(root, name), {
      errorOnExist: true,
      force: false,
    });
}
if (duel) {
  for (const name of ['media/rowan.glb', 'reference/Avatar-license.md']) {
    const file = resolve(root, name);
    cpSync(resolve(assets, 'portrait', name), file, { errorOnExist: true, force: false });
  }
}
if (dispatch) cpSync(resolve(assets, 'performer/dispatch.json'), resolve(root, 'film.json'));
for (const name of ['LICENSE', 'NOTICES.md']) {
  cpSync(resolve(assets, '..', name), resolve(root, name), { errorOnExist: true, force: false });
}
console.log('Created', root, '\nIn that folder run npm ci --ignore-scripts, then npm run preview.');
