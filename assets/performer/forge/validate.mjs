import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { validateBytes } from 'gltf-validator';

// Self-contained GLB only. Validation must never fetch an external resource.
export async function validate(glb) {
  const report = await validateBytes(glb, { maxIssues: 100 });
  const { numErrors, numWarnings, messages } = report.issues;
  for (const issue of messages.filter((m) => m.severity === 1).slice(0, 5))
    console.warn(issue.code, issue.message);
  if (numErrors)
    throw Error(
      'GLB validation failed. ' +
        messages
          .filter((m) => m.severity === 0)
          .slice(0, 5)
          .map((m) => m.code + ' ' + m.message)
          .join(' '),
    );
  return { errors: numErrors, warnings: numWarnings };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const path = process.argv[2] ?? 'media/Fern.glb';
  console.log(path, await validate(new Uint8Array(readFileSync(path))));
}
