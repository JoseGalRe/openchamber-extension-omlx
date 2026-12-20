import { expect, it, vi } from 'vite-plus/test';

import packageJson from '#root/package.json' with { type: 'json' };

import { StatusSection } from '../status/status.tsx';
import { flush, getByRole, mountView } from '../testing/testing.ts';

import { Panel } from './panel.tsx';

import type { LocaleHost } from '../locale/locale.types.ts';

it('localizes both frames and folds only the panel section', async () => {
  const previous = document.documentElement.lang;
  const onLocale = vi.fn<NonNullable<LocaleHost['onLocale']>>(() => vi.fn<() => void>());

  const host = { onLocale };

  const panel = mountView(() => <Panel host={host} />);
  const status = mountView(() => <StatusSection host={host} />);

  try {
    expect(panel.root.textContent).toContain(`Version ${packageJson.version}`);

    for (const [listener] of onLocale.mock.calls) {
      listener('es');
    }

    await flush();

    expect(panel.root.textContent).toContain(`Versión ${packageJson.version}`);
    getByRole(panel.root, 'button', 'oMLX').click();

    await flush();

    expect(panel.root.textContent).not.toContain(packageJson.version);
    expect(status.root.textContent).toContain(`Versión ${packageJson.version}`);
  } finally {
    panel.dispose();

    status.dispose();

    document.documentElement.lang = previous;
  }
});
