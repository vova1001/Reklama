import { test } from 'node:test';
import assert from 'node:assert/strict';
import { destination, registrationMode, rememberGoogleMode, takeGoogleMode } from '../../src/lib/registration.ts';

test('only two registration modes have a fixed editor destination', () => {
  for (const value of [null, undefined, 'staff', 'constructor', '__proto__', ['creator'], '/admin', '//example.org']) {
    assert.equal(registrationMode(value), undefined);
  }
  assert.equal(destination[registrationMode('creator')], '/app/card');
  assert.equal(destination[registrationMode('business')], '/app/tasks/new');
});

test('OAuth selection is single-use, expires and never accepts a URL from storage', (t) => {
  let value;
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      setItem(_, v) { value = v; },
      getItem() { return value; },
      removeItem() { value = null; },
    },
  });
  t.after(() => {
    if (saved) Object.defineProperty(globalThis, 'sessionStorage', saved);
    else delete globalThis.sessionStorage;
  });
  rememberGoogleMode('creator');
  assert.equal(takeGoogleMode(), 'creator');
  assert.equal(takeGoogleMode(), undefined);
  rememberGoogleMode('business');
  rememberGoogleMode(undefined);
  assert.equal(takeGoogleMode(), undefined);
  for (const bad of ['{', JSON.stringify({ mode: '//example.org', at: Date.now() }),
    JSON.stringify({ mode: 'creator', at: Date.now() - 600000 })]) {
    value = bad;
    assert.equal(takeGoogleMode(), undefined);
    assert.equal(value, null);
  }
  Object.defineProperty(globalThis, 'sessionStorage', { get() { throw new Error('Storage disabled'); } });
  rememberGoogleMode('business');
  assert.equal(takeGoogleMode(), undefined);
});
