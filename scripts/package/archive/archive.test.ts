import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vite-plus/test';

import { buildZip, limitViolations, packageFiles, readPackage, ZIP_LIMITS } from './archive.ts';

describe('limitViolations', () => {
  it('is empty for an archive inside every limit, at the limit included', () => {
    expect(limitViolations({ compressedBytes: 1000, files: 10, uncompressedBytes: 2000 })).toEqual([]);
    expect(limitViolations(ZIP_LIMITS)).toEqual([]);
  });

  it('names each limit the archive goes over', () => {
    expect(limitViolations({ ...ZIP_LIMITS, files: ZIP_LIMITS.files + 1 })).toEqual(['501 files, the limit is 500.']);

    expect(
      limitViolations({
        compressedBytes: ZIP_LIMITS.compressedBytes + 1,
        files: ZIP_LIMITS.files + 1,
        uncompressedBytes: ZIP_LIMITS.uncompressedBytes + 1,
      }),
    ).toHaveLength(3);
  });
});

describe('readPackage', () => {
  it('reads the name and version of a package.json', () => {
    expect(readPackage('{"name":"x","version":"1.0.0","private":true}')).toEqual({ name: 'x', version: '1.0.0' });
  });

  it('is null without a name or a version', () => {
    expect(readPackage('{"name":"x"}')).toBeNull();
    expect(readPackage('{"name":"x","version":1}')).toBeNull();
    expect(readPackage('null')).toBeNull();
  });
});

describe('packageFiles and buildZip', () => {
  it('includes the plugin and README images but skips older ZIPs, stale bundles and unrelated docs', async () => {
    const root = await mkdtemp(join(tmpdir(), 'omlx-archive-'));

    try {
      await mkdir(join(root, 'dist', 'service'), { recursive: true });
      await mkdir(join(root, 'docs', 'assets', 'screenshots'), { recursive: true });
      await writeFile(join(root, 'docs', 'assets', 'diagram.svg'), '<svg/>');
      await writeFile(join(root, 'docs', 'assets', 'screenshots', 'panel.png'), Uint8Array.of(137, 80, 78, 71));
      await writeFile(join(root, 'docs', 'assets', 'old.zip'), 'ignored');
      await mkdir(join(root, 'dist', 'plugin'));
      await writeFile(join(root, 'dist', 'plugin', 'index.js'), 'export default {};');
      await writeFile(join(root, 'dist', 'plugin', 'old.js'), 'ignored');
      await writeFile(join(root, 'dist', 'icon.svg'), '<svg/>');
      await writeFile(join(root, 'docs', 'releasing.md'), 'ignored');
      await writeFile(join(root, 'package.json'), '{"name":"x"}');
      await writeFile(join(root, 'README.md'), '# hi');
      await writeFile(join(root, 'LICENSE'), 'MIT');
      await writeFile(join(root, 'CHANGELOG.md'), '# changes');
      await writeFile(join(root, 'dist', 'service', 'index.js'), 'export {};');
      await writeFile(join(root, 'dist', 'old.zip'), 'ignored');

      const files = await packageFiles(root);

      expect(files).toEqual([
        'CHANGELOG.md',
        'LICENSE',
        'README.md',
        'dist/icon.svg',
        'dist/plugin/index.js',
        'dist/service/index.js',
        'docs/assets/diagram.svg',
        'docs/assets/screenshots/panel.png',
        'package.json',
      ]);

      const built = await buildZip(root, files);

      expect(built.size.files).toBe(9);
      // DOS local time and date in the first ZIP file header: midnight, January 1, 2026.
      expect(built.bytes.slice(10, 14)).toEqual(Uint8Array.of(0, 0, 0x21, 0x5C));
      expect(built.size.compressedBytes).toBe(built.bytes.byteLength);
      expect(built.size.uncompressedBytes).toBeGreaterThan(0);
      expect(Object.keys(unzipSync(built.bytes)).toSorted((a, b) => (a < b ? -1 : Number(a > b)))).toEqual(files);
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });
});
