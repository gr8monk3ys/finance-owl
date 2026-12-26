import { afterEach, describe, expect, it, vi } from 'vitest';
import { actions, load } from './+page.server';

function mockApi(body: unknown, status = 200) {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    }),
  );
  global.fetch = fetchMock as typeof fetch;
  return fetchMock;
}

function event(fields: Record<string, string> = {}) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) formData.set(key, value);
  return {
    request: { formData: async () => formData } as Request,
    locals: { accessToken: 'access-token' },
  } as never;
}

describe('privacy page server', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('shows a pending deletion request and when it is scheduled', async () => {
    const deletion = {
      status: 'pending_deletion',
      scheduledAt: '2026-03-31T12:00:00.000Z',
      requestedAt: '2026-03-17T12:00:00.000Z',
      daysRemaining: 14,
    };
    const fetchMock = mockApi(deletion);

    expect(await load(event())).toEqual({ deletion });
    expect(fetchMock.mock.calls[0]?.[0]).toMatch(/\/api\/account\/delete\/status$/);
  });

  it('still renders when the status request fails', async () => {
    mockApi({ message: 'Bad Request' }, 400);

    expect(await load(event())).toEqual({ deletion: null });
  });

  it('requests account deletion through the live account-deletion route', async () => {
    const fetchMock = mockApi({ status: 'pending' });

    const result = await actions.requestDeletion(event({ reason: 'Moving to another app' }));

    expect(result).toEqual({ success: true, message: 'Deletion request submitted' });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toMatch(/\/api\/account\/delete$/);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ reason: 'Moving to another app' });
  });

  it('cancels a pending deletion, as the confirmation email promises', async () => {
    const fetchMock = mockApi({ status: 'cancelled' });

    const result = await actions.cancelDeletion(event());

    expect(result).toEqual({ success: true, message: 'Deletion request cancelled' });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toMatch(/\/api\/account\/delete\/cancel$/);
    expect(init.method).toBe('POST');
  });
});
