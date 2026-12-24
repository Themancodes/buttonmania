import test from 'node:test';
import assert from 'node:assert/strict';
import { h, render } from 'preact';
import { store } from '../web/src/store.ts';

test('a change that arrives while the first screen is being drawn is still shown', async () => {
  const s = store({ text: 'connecting' }), drawn: string[] = [];
  const Screen = () => { drawn.push(s.use().text); if (drawn.length === 1) s.set({ text: 'playing' }); return null; };
  render(h(Screen, {}), { childNodes: [], nodeType: 1 } as any);
  await new Promise(r => setTimeout(r, 20));
  assert.equal(drawn.at(-1), 'playing');
});
