import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webLink } from '../../src/lib/web-link.ts';

test('User content accepts only absolute web links without credentials', () => {
  for (const input of [
    'javascript:void(0)',
    'data:text/plain,example',
    '//example.org',
    '/local',
    'https://user@example.org',
    'not a URL',
  ]) {
    assert.equal(webLink(input), undefined, input);
  }
  assert.equal(webLink('https://example.org/news?q=test'), 'https://example.org/news?q=test');
});
