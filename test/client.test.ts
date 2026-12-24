import test from 'node:test';
import assert from 'node:assert/strict';
import { connect } from '../shared/client.ts';

/** Counts how many connections were made. */
function fake() {
  const made: any[] = [];
  class Socket { readyState = 1; onopen: any; onmessage: any; onclose: any; onerror: any; constructor() { made.push(this); } send() {} close() {} }
  const client = connect({ url: 'ws://x', first: { t: 'hello', slug: 'x' }, onMessage: () => {}, Socket: Socket as any });
  made[0].onopen();
  return { made, client };
}

test('a phone whose clock stopped while it slept asks for the true time again', t => {
  const { made, client } = fake(), now = Date.now();
  t.after(client.close);
  client.wake();
  assert.equal(made.length, 1, 'a normal look away keeps the connection');
  t.mock.method(Date, 'now', () => now + 3000); // the real clock moved on, the one in the browser did not
  client.wake();
  assert.equal(made.length, 2);
});
