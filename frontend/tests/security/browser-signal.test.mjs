import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserSignal } from '../../src/lib/browser-signal.ts';

const origin = 'https://dev.dealdo.site';
const chunk = origin + '/_next/static/chunks/main.js';

test('browser signal retains only a known class and same-origin application coordinates', () => {
  const err = new TypeError('secret');
  assert.equal(browserSignal(err, false, chunk + '?token=private', 7, 18, origin), 'TypeError:7:18');
  assert.equal(browserSignal(err, false, 'https://other.invalid/main.js', 7, 18, origin), 'TypeError:0:0');
  assert.equal(browserSignal(err, false, origin + '/profile/123', 7, 18, origin), 'TypeError:0:0');
  assert.equal(browserSignal(err, false, chunk, 1, 100000000, origin), 'TypeError:0:0');
  err.name = 'private@example.test';
  err.stack = 'secret\n at Sensitive (' + chunk + ':11:37)';
  assert.equal(browserSignal(err, true, '', 0, 0, origin), 'UnhandledRejection:11:37');
  assert.equal(browserSignal('token', true, '', 0, 0, origin), 'UnhandledRejection:0:0');
});
