import { existsSync, mkdirSync, cpSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const target = process.argv[2];
if (!target || process.argv.length !== 3) throw Error('Usage: node create.mjs <new-project-folder>');
const root = resolve(target);
if (existsSync(root)) throw Error('Choose a new folder. Already exists: ' + root);
const template = fileURLToPath(new URL('../assets/studio/', import.meta.url));
if (root.startsWith(template)) throw Error('Choose a folder outside the studio template.');
mkdirSync(root, { recursive: true });
cpSync(template, root, {
  recursive: true,
  errorOnExist: true,
  force: false,
  filter: (path) => !/[\\/](node_modules|out|\.git)$/.test(path),
});
console.log('Created', root, '\nIn that folder run npm ci, then npm run preview.');
