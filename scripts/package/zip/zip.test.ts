import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parseManifestJson } from '@openchamber/sdk/schemas';
import { unzipSync } from 'fflate';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import packageJson from '#root/package.json' with { type: 'json' };
import { assetName, unscopedName } from '#root/scripts/release/metadata/metadata.ts';

import { limitViolations, readPackage, ZIP_LIMITS } from '../archive/archive.ts';

import type { BuiltZip, PackageInfo } from '../archive/archive.types.ts';
import type { LocalEntry } from './zip.types.ts';

const { buildZip, readFile, writeFile } = vi.hoisted(() => ({
  buildZip: vi.fn<() => Promise<BuiltZip>>(),
  readFile: vi.fn<() => Promise<string>>(),
  writeFile: vi.fn<(path: string, data: string | Uint8Array) => Promise<void>>(),
}));

vi.mock('node:fs/promises', () => ({
  copyFile: vi.fn<() => Promise<void>>(),
  readFile,
  writeFile,
}));

vi.mock(import('../archive/archive.ts'), async (original) => ({
  ...(await original()),
  buildZip,
  packageFiles: () => Promise.resolve(['package.json']),
}));

const LOCAL_FILE = 0x04_03_4B_50;
const CENTRAL_DIRECTORY = 0x02_01_4B_50;

const { name, version }: PackageInfo = readPackage(readFileSync('package.json', 'utf8')) ?? { name: '', version: '' };
const zipPath = join('dist', assetName(name, version));

let zip = new Uint8Array();
let files: Record<string, Uint8Array> = {};

beforeAll(() => {
  if (!existsSync(zipPath)) {
    return;
  }

  zip = new Uint8Array(readFileSync(zipPath));
  files = unzipSync(zip);
});

/**
 * The flags, method and name of every local file header, walked the way OpenChamber's extractor walks them.
 *
 * @param archive The raw ZIP archive bytes.
 *
 * @returns The parsed local file header entries.
 */
function localEntries(archive: Uint8Array): LocalEntry[] {
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  const entries: LocalEntry[] = [];

  let offset = 0;

  while (view.getUint32(offset, true) === LOCAL_FILE) {
    const compressedSize = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;

    entries.push({
      flags: view.getUint16(offset + 6, true),
      method: view.getUint16(offset + 8, true),
      name: new TextDecoder().decode(archive.subarray(nameStart, nameStart + nameLength)),
    });

    offset = nameStart + nameLength + extraLength + compressedSize;
  }

  expect(view.getUint32(offset, true)).toBe(CENTRAL_DIRECTORY);

  return entries;
}

function text(file: string): string {
  expect(Object.keys(files)).toContain(file);

  return new TextDecoder().decode(files[file]);
}

describe('ZIP command', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetAllMocks();
  });

  it('validates the extension manifest before writing the ZIP', async () => {
    readFile.mockResolvedValueOnce('{}');

    await expect(import('./zip.ts')).rejects.toThrow('package.json has no name or version');
    expect(writeFile).not.toHaveBeenCalled();
  });

  it('refuses an oversized build without writing the ZIP', async () => {
    readFile.mockResolvedValue('{"name":"package","version":"1.0.0"}');

    buildZip.mockResolvedValue({
      bytes: new Uint8Array(),
      size: { ...ZIP_LIMITS, files: ZIP_LIMITS.files + 1 },
    });

    await expect(import('./zip.ts')).rejects.toThrow(`${ZIP_LIMITS.files + 1} files`);
    expect(writeFile.mock.calls.some(([path]) => path.endsWith('.zip'))).toBe(false);
  });

  it('writes the built bytes under the extension version', async () => {
    const bytes = new Uint8Array([1, 2, 3]);

    readFile.mockResolvedValueOnce('{"name":"@team/extension","version":"4.5.6"}');

    buildZip.mockResolvedValue({ bytes, size: { compressedBytes: bytes.length, files: 1, uncompressedBytes: 4 } });

    await import('./zip.ts');

    expect(writeFile).toHaveBeenCalledWith(expect.stringContaining('dist/extension-4.5.6.zip'), bytes);
  });
});

describe.skipIf(!existsSync(zipPath))('the extension ZIP', () => {
  it('stays within OpenChamber’s install limits', () => {
    const uncompressedBytes = Object.values(files).reduce((sum, data) => sum + data.byteLength, 0);

    expect(limitViolations({ compressedBytes: zip.byteLength, files: Object.keys(files).length, uncompressedBytes })).toEqual(
      [],
    );

    expect(zip.byteLength).toBeLessThanOrEqual(ZIP_LIMITS.compressedBytes);
  });

  it('uses only entries OpenChamber’s extractor accepts', () => {
    for (const entry of localEntries(zip)) {
      expect({ descriptor: entry.flags & 0x00_08, encrypted: entry.flags & 0x00_01, name: entry.name }).toEqual({
        descriptor: 0,
        encrypted: 0,
        name: entry.name,
      });

      expect([0, 8]).toContain(entry.method);
      expect(entry.name).not.toMatch(/^\/|^\.\/|\\|(^|\/)\.\.(\/|$)/);
    }
  });

  it('has the manifest, README, LICENSE and CHANGELOG at the root, and no sources', () => {
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['package.json', 'README.md', 'LICENSE', 'CHANGELOG.md']));
    expect(Object.keys(files)).not.toContain('dist/CHANGELOG.md');
    expect(Object.keys(files).filter((file) => /\.ts$|^src\/|node_modules|\.zip$/.test(file))).toEqual([]);
  });

  it('links to public README images and ships only the local extension icon', () => {
    const base = 'https://raw.githubusercontent.com/JoseGalRe/openchamber-extension-omlx/main/docs/assets/';
    const images = readdirSync('docs/assets').map((file) => `${base}${file}`);
    const links = text('README.md').matchAll(/(?:src|srcset|href)="([^"]+\.(?:png|svg))"/g);

    expect(new Set(Array.from(links, (match) => match[1]))).toEqual(new Set(images));
    expect(Object.keys(files).filter((path) => /\.(?:png|svg)$/.test(path))).toEqual(['dist/icon.svg']);
    expect(JSON.parse(text('package.json'))).toMatchObject({ files: expect.not.arrayContaining(['docs/assets']) });
  });

  it('ships the complete changelog at the root and includes it in the npm file list', () => {
    const changelog = 'CHANGELOG.md';

    expect(text(changelog)).toBe(readFileSync('CHANGELOG.md', 'utf8'));
    expect(JSON.parse(text('package.json'))).toMatchObject({ files: expect.arrayContaining([changelog]) });
  });

  it('keeps the same OpenChamber identity and contributions under both npm names', () => {
    const secondary = { ...packageJson, name: unscopedName(name) };

    expect(parseManifestJson(JSON.stringify(secondary))).toStrictEqual(parseManifestJson(text('package.json')));
  });

  it('declares the oMLX frames, service and provider plugin', () => {
    const parsed = parseManifestJson(text('package.json'));

    if (!parsed.ok) {
      throw new Error(parsed.message);
    }

    const { opencodePlugin, page, panel, service, statusSection } = parsed.manifest.contributes;

    expect(parsed.version).toBe(version);
    expect(panel.id).toBe('omlx');
    expect(`ext-${panel.id}`.length).toBeLessThanOrEqual(28);
    expect(text(panel.icon)).toContain('<svg');
    expect(panel.entry).toBe('dist/panel/index.html');
    expect(page).toBe(true);
    expect(typeof statusSection === 'object' ? statusSection.entry : null).toBe('dist/status/index.html');
    expect(text('dist/panel/index.html')).toContain('main.js');
    expect(text('dist/panel/main.js').length).toBeGreaterThan(0);
    expect(text('dist/status/index.html')).toContain('main.js');
    expect(text('dist/status/main.js').length).toBeGreaterThan(0);
    expect(service).toMatchObject({ entry: 'dist/service/index.js', runtime: 'host' });
    expect(text('dist/service/index.js')).toContain('createServer');
    expect(opencodePlugin).toBe('dist/plugin');
    expect(text('dist/plugin/index.js')).toContain('openchamber-omlx');
    expect(parsed.manifest.contributes.providerLogos?.['openchamber-omlx']).toBe(panel.icon);
    expect(parsed.manifest.contributes.providerLogos?.['openchamber-omlx-128']).toBe(panel.icon);
    expect(parsed.manifest.contributes.providerLogos?.['omlx-128']).toBe(panel.icon);
  });

  it('carries a service that imports only Node’s own modules', () => {
    const importPattern = /\bfrom\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;

    const source = text('dist/service/index.js');
    const specifiers = Array.from(source.matchAll(importPattern), (match) => match[1] ?? match[2] ?? '');

    expect(specifiers.filter((specifier) => !specifier.startsWith('node:'))).toEqual([]);
  });
});
