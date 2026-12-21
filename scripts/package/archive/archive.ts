import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { zipSync } from 'fflate';

import type { BuiltZip, PackageInfo, ZipSize } from './archive.types.ts';
import type { Zippable } from 'fflate';

/**
 * The limits OpenChamber 2.7 enforces when it installs a ZIP (`server/lib/guests/install.js` and `extract-zip.js`).
 */
export const ZIP_LIMITS: ZipSize = {
  compressedBytes: 20 * 1024 * 1024,
  files: 500,
  uncompressedBytes: 40 * 1024 * 1024,
};

/**
 * Files at the package root that ship next to the bundles and README images.
 */
const ROOT_FILES = ['package.json', 'README.md', 'LICENSE', 'CHANGELOG.md'];

const BUILD_OUTPUT = /^dist\/(?:icon\.svg$|plugin\/index\.js$|(?:panel|status|service)\/)/;

/**
 * ZIP timestamps store local calendar fields. Keep those identical in every time zone.
 */
const ENTRY_DATE = new Date(2026, 0, 1);

/**
 * Collect the declared build outputs and README images, leaving unrelated files and old archives out.
 *
 * @param root The package root.
 *
 * @returns Package-relative paths, `/`-separated and sorted.
 */
export async function packageFiles(root: string): Promise<string[]> {
  const [dist, assets] = await Promise.all([
    readdir(join(root, 'dist'), { recursive: true, withFileTypes: true }),
    readdir(join(root, 'docs', 'assets'), { recursive: true, withFileTypes: true }),
  ]);

  const files = [...dist, ...assets]
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .filter((file) => file.startsWith('docs/assets/') || BUILD_OUTPUT.test(file))
    .filter((file) => !file.endsWith('.zip'));

  return [...ROOT_FILES, ...files].toSorted((a, b) => (a < b ? -1 : Number(a > b)));
}

/**
 * Says which install limits an archive goes over.
 *
 * @param size The archive's size.
 *
 * @returns One sentence per limit it goes over; empty when it installs.
 */
export function limitViolations(size: ZipSize): string[] {
  const violations: string[] = [];

  if (size.files > ZIP_LIMITS.files) {
    violations.push(`${size.files} files, the limit is ${ZIP_LIMITS.files}.`);
  }

  if (size.compressedBytes > ZIP_LIMITS.compressedBytes) {
    violations.push(`${size.compressedBytes} bytes compressed, the limit is ${ZIP_LIMITS.compressedBytes}.`);
  }

  if (size.uncompressedBytes > ZIP_LIMITS.uncompressedBytes) {
    violations.push(`${size.uncompressedBytes} bytes uncompressed, the limit is ${ZIP_LIMITS.uncompressedBytes}.`);
  }

  return violations;
}

/**
 * Zips files with `package.json` at the archive root. fflate's sync writer stores sizes in the local headers and never
 * uses data descriptors, which OpenChamber's extractor refuses.
 *
 * @param root The package root.
 * @param files Package-relative paths, as `packageFiles` lists them.
 *
 * @returns The archive and its size.
 */
export async function buildZip(root: string, files: readonly string[]): Promise<BuiltZip> {
  const entries: Zippable = {};

  let uncompressedBytes = 0;

  for (const file of files) {
    const data = new Uint8Array(await readFile(join(root, file)));

    uncompressedBytes += data.byteLength;
    entries[file] = [data, { mtime: ENTRY_DATE }];
  }

  const bytes = zipSync(entries, { level: 9 });

  return { bytes, size: { compressedBytes: bytes.byteLength, files: files.length, uncompressedBytes } };
}

/**
 * Reads the name and version of a package.json.
 *
 * @param json The package.json's text.
 *
 * @returns The name and version, or `null` when either is missing or not a string.
 */
export function readPackage(json: string): null | PackageInfo {
  const manifest: unknown = JSON.parse(json);

  if (manifest === null || typeof manifest !== 'object' || !('name' in manifest) || !('version' in manifest)) {
    return null;
  }

  const { name, version } = manifest;

  return typeof name === 'string' && typeof version === 'string' ? { name, version } : null;
}
