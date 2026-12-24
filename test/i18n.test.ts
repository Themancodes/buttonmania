import test from 'node:test';
import assert from 'node:assert/strict';
import { TEXT } from '../web/src/i18n.ts';

test('both languages have the same texts with the same blanks to fill', () => {
  const blanks = (s: string) => [...s.matchAll(/\{\w+\}/g)].map(m => m[0]).sort();
  assert.deepEqual(Object.keys(TEXT.es).sort(), Object.keys(TEXT.en).sort());
  for (const key of Object.keys(TEXT.en) as (keyof typeof TEXT.en)[]) {
    assert.deepEqual(blanks(TEXT.es[key]), blanks(TEXT.en[key]), key);
    assert.ok(TEXT.es[key].trim() && !/\u2014/.test(TEXT.es[key] + TEXT.en[key]), key);
  }
});
