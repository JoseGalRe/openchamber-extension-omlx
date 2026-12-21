import { globSync } from 'node:fs';

import { expect, it } from 'vite-plus/test';

it('keeps a matching test beside each source module and reusable fixture', () => {
  const files = new Set(globSync('{src,tests/fixtures}/**/*.{ts,tsx}', { cwd: new URL('../', import.meta.url) }));

  expect(files.size).toBeGreaterThan(0);

  for (const file of files) {
    if (file.endsWith('.types.ts') || file.endsWith('.d.ts') || /\.test\.tsx?$/.test(file)) {
      continue;
    }

    const test = file.replace(/\.tsx?$/, '.test$&');

    expect(files.has(test), `Missing ${test} for ${file}`).toBe(true);
  }
});
