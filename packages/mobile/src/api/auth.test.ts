/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import './native-mocks.js';

const { changePassword } = await import('./auth');
const { getAccessToken, getRefreshToken, setTokens } = await import('./client');

const originalFetch = globalThis.fetch;
let requests: string[] = [];

function respond(status: number, body: unknown) {
  globalThis.fetch = (async (url: string) => {
    requests.push(new URL(url).pathname);
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
}

beforeEach(async () => {
  requests = [];
  await setTokens('old-access', 'old-refresh');
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test('a changed password keeps this device signed in with the new tokens', async () => {
  respond(200, { accessToken: 'new-access', refreshToken: 'new-refresh' });

  await changePassword('old password', 'new password');

  assert.equal(await getAccessToken(), 'new-access');
  assert.equal(await getRefreshToken(), 'new-refresh');
});

test('a wrong current password does not sign the user out', async () => {
  respond(401, { message: 'Current password is incorrect' });

  await assert.rejects(changePassword('typo', 'new password'), {
    message: 'Current password is incorrect',
  });
  assert.deepEqual(requests, ['/api/auth/change-password']);
  assert.equal(await getRefreshToken(), 'old-refresh');
});
