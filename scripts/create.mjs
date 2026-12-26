import { existsSync, mkdirSync, cpSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [, , target, option] = process.argv;
const portrait = option === '--portrait';
if (!target || target.startsWith('--') || (option !== undefined && !portrait) || process.argv.length > 4)
  throw Error('Usage: node create.mjs <new-project-folder> [--portrait]');
const root = resolve(target);
if (existsSync(root)) throw Error('Choose a new folder. Already exists: ' + root);
const assets = fileURLToPath(new URL('../assets/', import.meta.url));
const template = resolve(assets, 'studio');
if (root.toLowerCase().startsWith(assets.toLowerCase()))
  throw Error('Choose a folder outside the studio assets.');
mkdirSync(root, { recursive: true });
cpSync(template, root, {
  recursive: true,
  errorOnExist: true,
  force: false,
  filter: (path) =>
    !/[\\/](node_modules|out|\.git)$/.test(path) &&
    !(portrait && /[\\/](audio|film\.json|meadow\.js|valley\.js|pip\.js)$/.test(path)),
});
if (portrait)
  cpSync(resolve(assets, 'portrait'), root, { recursive: true, errorOnExist: true, force: false });
console.log('Created', root, '\nIn that folder run npm ci, then npm run preview.');
