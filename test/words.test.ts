import test from 'node:test';
import assert from 'node:assert/strict';
import { slugOf } from '../shared/slug.ts';
import { makeName, nameKey, WORDS } from '../server/words.ts';

test('enough words in both languages, none repeated', () => {
  for (const nouns of [WORDS.en.nouns, [...WORDS.es.m, ...WORDS.es.f]]) {
    assert.ok(nouns.length >= 150, `${nouns.length} nouns`);
    assert.equal(new Set(nouns.map(nameKey)).size, nouns.length);
  }
  for (const adjectives of [WORDS.en.adjectives, WORDS.es.adjectives]) {
    assert.ok(adjectives.length >= 100, `${adjectives.length} adjectives`);
    assert.equal(new Set(adjectives.map(nameKey)).size, adjectives.length);
  }
});
test('typing a name works with accents, capitals, spaces or no dash', () => {
  for (const typed of ['oruga-mojada', 'Oruga  Mojada', 'orugamojada', ' ORUGA mojada '])
    assert.equal(nameKey(typed), 'orugamojada');
  assert.equal(nameKey('Ñandú Mágico'), 'nandumagico');
});
test('Spanish adjectives agree with the noun, and links have no accents', () => {
  const feminine = new Set(WORDS.es.f), masculine = new Set(WORDS.es.m);
  for (let i = 0; i < 2000; i++) {
    const { slug, words: [noun, adjective] } = makeName('es', () => false)!;
    assert.match(slug, /^[a-z]+-[a-z]+$/);
    if (feminine.has(noun)) assert.doesNotMatch(adjective, /o$/);
    else { assert.ok(masculine.has(noun)); assert.doesNotMatch(adjective, /a$/); }
  }
  assert.match(makeName('en', () => false)!.slug, /^[a-z]+-[a-z]+$/);
});
test('never returns a name that is in use, and finds the last free one', () => {
  const only = nameKey(WORDS.en.adjectives[7] + WORDS.en.nouns[9]);
  assert.equal(nameKey(makeName('en', key => key !== only)!.slug), only);
  assert.equal(makeName('en', () => true), null);
});
test('a link works however it was typed', () => {
  for (const typed of ['/Oruga%20Mojada', 'oruga-mojada/', ' Oruga  mojada', 'ÓRUGA MOJADA']) assert.equal(slugOf(typed), 'oruga-mojada');
  assert.equal(slugOf('/%'), ''); assert.equal(slugOf('/'), '');
});
