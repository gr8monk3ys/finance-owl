import { afterEach, expect, it, vi } from 'vitest';
import { actions } from './+page.server';

const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
});

it('stays signed in after a password change, which revokes every existing session', async () => {
  global.fetch = vi
    .fn()
    .mockResolvedValue(
      Response.json({ accessToken: 'new-access', refreshToken: 'new-refresh', expiresIn: 900 }),
    ) as typeof fetch;
  const cookies = { set: vi.fn() };
  const formData = new FormData();
  formData.set('currentPassword', 'OldPassw0rd');
  formData.set('newPassword', 'NewPassw0rd');
  formData.set('confirmPassword', 'NewPassw0rd');

  const result = await actions.changePassword({
    request: { formData: async () => formData },
    locals: { accessToken: 'old-access' },
    cookies,
  } as never);

  expect(result).toEqual({ passwordSuccess: true });
  expect(cookies.set.mock.calls.map(([name, value]) => [name, value])).toEqual([
    ['access_token', 'new-access'],
    ['refresh_token', 'new-refresh'],
  ]);
});
