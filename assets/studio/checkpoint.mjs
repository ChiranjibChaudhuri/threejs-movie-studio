import { createReadStream, existsSync, readdirSync, statSync, readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

export async function hashFiles(names) {
  const hash = createHash('sha256');
  async function add(path) {
    if (!existsSync(path)) return;
    if (statSync(path).isDirectory()) {
      for (const f of readdirSync(path).sort()) await add(path + '/' + f);
    } else {
      hash.update(path + '\0');
      for await (const chunk of createReadStream(path)) hash.update(chunk);
    }
  }
  for (const f of names) await add(f);
  return hash.digest('hex');
}

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
function atomic(file, bytes) {
  const temp = file + '.' + process.pid + '.tmp';
  writeFileSync(temp, bytes);
  renameSync(temp, file);
}

// Save only finished raw tiles. Filtering and video encoding can be changed
// independently, so no processed pixels become inputs to accumulation.
export function traceCheckpoint(folder, options) {
  const key = digest(JSON.stringify(options));
  const { grid, samples } = options;
  const path = (frame, tile) => join(folder, key, String(frame), String(tile));
  return {
    key,
    save(frame, tile, png, info) {
      const file = path(frame, tile);
      mkdirSync(join(folder, key, String(frame)), { recursive: true });
      atomic(file + '.png', png);
      atomic(file + '.json', JSON.stringify({ key, frame, tile, hash: digest(png), info }));
    },
    read(frame, tile) {
      try {
        const file = path(frame, tile),
          entry = JSON.parse(readFileSync(file + '.json', 'utf8'));
        if (
          entry.key !== key ||
          entry.tile !== tile ||
          entry.frame !== frame ||
          !Number.isFinite(entry.info?.minimum) ||
          entry.info.minimum < samples ||
          JSON.stringify(entry.info.gpu) !== JSON.stringify(options.gpu)
        )
          return;
        const png = readFileSync(file + '.png');
        if (
          png.readUInt32BE(16) !== grid.w ||
          png.readUInt32BE(20) !== grid.h ||
          digest(png) !== entry.hash
        )
          return;
        return { png, info: entry.info };
      } catch (error) {
        if (error.code !== 'ENOENT' && !(error instanceof SyntaxError || error instanceof RangeError))
          throw error;
      }
    },
  };
}

export function sequenceFilters({ temporal, denoise, sharp }, count) {
  if (temporal) {
    if (!Number.isInteger(count) || count < 5)
      throw Error('Use --temporal with at least five consecutive frames');
    // Trim first so adjacent rerenders never contribute a stale future frame.
    return [
      '-vf',
      'trim=end_frame=' +
        count +
        ',format=yuv444p,atadenoise=s=5:0a=0.027:0b=0.06:1a=0.031:1b=0.064:2a=0.031:2b=0.064' +
        (sharp ? ',unsharp=5:5:0.58:3:3:0' : ''),
    ];
  }
  return denoise ? ['-vf', 'hqdn3d=2:2:3:2'] : [];
}
