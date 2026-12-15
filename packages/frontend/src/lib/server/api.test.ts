import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, isRouteMissing } from './api';

describe('api', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('returns parsed json responses', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    ) as typeof fetch;

    await expect(api('/health')).resolves.toEqual({ ok: true });
    expect(global.fetch).toHaveBeenCalledWith(
      'http://localhost:4000/api/health',
      expect.objectContaining({
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  });

  it('returns text when rawText is requested', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response('plain text response', {
        status: 200,
        headers: { 'content-type': 'text/plain' },
      }),
    ) as typeof fetch;

    await expect(api('/health', { rawText: true })).resolves.toBe('plain text response');
  });

  it('includes bearer auth and request body when provided', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ saved: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    ) as typeof fetch;

    await api('/accounts', {
      method: 'POST',
      body: { name: 'Checking' },
      accessToken: 'token-123',
    });

    expect(global.fetch).toHaveBeenCalledWith(
      'http://localhost:4000/api/accounts',
      expect.objectContaining({
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-123',
        },
        body: JSON.stringify({ name: 'Checking' }),
      }),
    );
  });

  it('surfaces backend error messages for non-retryable failures', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: 'Invalid credentials' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      }),
    ) as typeof fetch;

    await expect(api('/auth/login')).rejects.toThrow('Invalid credentials');
  });

  it('retries a transient server error once', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'server down' }), {
          status: 503,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      ) as typeof fetch;

    await expect(api('/health')).resolves.toEqual({ ok: true });
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('does not retry client errors and keeps their status', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: 'Bad id' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      }),
    ) as typeof fetch;

    const err = await api('/budgets/x').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(400);
    expect(isRouteMissing(err)).toBe(false);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('tells a missing backend route apart from a missing record', async () => {
    const respond404 = (message: string) =>
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ statusCode: 404, message }), {
          status: 404,
          headers: { 'content-type': 'application/json' },
        }),
      ) as typeof fetch;

    global.fetch = respond404('Cannot GET /api/credit/score');
    const missingRoute = await api('/credit/score').catch((e) => e);
    expect(isRouteMissing(missingRoute)).toBe(true);
    expect(global.fetch).toHaveBeenCalledTimes(1);

    global.fetch = respond404('Account not found');
    const missingRecord = await api('/accounts/abc').catch((e) => e);
    expect(missingRecord.status).toBe(404);
    expect(isRouteMissing(missingRecord)).toBe(false);
  });
});
