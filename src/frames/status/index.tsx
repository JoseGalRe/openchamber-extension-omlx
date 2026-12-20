import { connectHost } from '@openchamber/sdk';
import { applyHostReady } from '@openchamber/sdk/ui';
import { render } from '@solidjs/web';

import { StatusSection } from './status.tsx';

const root = document.querySelector('#root');

if (root === null) {
  throw new Error('[omlx]: The Work Status page has no #root.');
}

const host = connectHost();

host.onReady((ready) => {
  applyHostReady(ready, document.documentElement);
});

render(() => <StatusSection host={host} />, root);
