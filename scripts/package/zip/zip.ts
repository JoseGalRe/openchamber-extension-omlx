import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { assetName } from '#root/scripts/release/metadata/metadata.ts';

import { buildZip, limitViolations, packageFiles, readPackage } from '../archive/archive.ts';

const ROOT = fileURLToPath(new URL('.', import.meta.resolve('#root/package.json')));

function fail(message: string): never {
  throw new Error(`zip: ${message}`);
}

const { name, version } = readPackage(await readFile(join(ROOT, 'package.json'), 'utf8'))
  ?? fail('package.json has no name or version.');

await copyFile(join(ROOT, 'assets', 'icon.svg'), join(ROOT, 'dist', 'icon.svg'));

await copyFile(join(ROOT, 'src', 'frames', 'panel', 'index.html'), join(ROOT, 'dist', 'panel', 'index.html'));
await copyFile(join(ROOT, 'src', 'frames', 'base.css'), join(ROOT, 'dist', 'panel', 'base.css'));
await copyFile(join(ROOT, 'src', 'frames', 'panel', 'styles.css'), join(ROOT, 'dist', 'panel', 'styles.css'));

await copyFile(join(ROOT, 'src', 'frames', 'status', 'index.html'), join(ROOT, 'dist', 'status', 'index.html'));
await copyFile(join(ROOT, 'src', 'frames', 'base.css'), join(ROOT, 'dist', 'status', 'base.css'));
await copyFile(join(ROOT, 'src', 'frames', 'status', 'styles.css'), join(ROOT, 'dist', 'status', 'styles.css'));

const { bytes, size } = await buildZip(ROOT, await packageFiles(ROOT));

const violations = limitViolations(size);

if (violations.length > 0) {
  fail(`the ZIP would not install on OpenChamber:\n${violations.join('\n')}`);
}

const output = join(ROOT, 'dist', assetName(name, version));

await writeFile(output, bytes);

console.info(`zip: ${output}, ${size.files} files, ${(size.compressedBytes / 1024).toFixed(1)} KB`);
