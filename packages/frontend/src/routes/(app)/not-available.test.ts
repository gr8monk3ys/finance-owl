import { afterEach, describe, expect, it, vi } from 'vitest';
import { load as billNegotiation } from './bills/negotiate/+page.server';
import { load as billNegotiationWizard } from './bills/negotiate/wizard/+page.server';
import { load as credit } from './credit/+page.server';
import { load as creditSimulator } from './credit/simulator/+page.server';
import { load as financialHealth } from './financial-health/+page.server';

const loaders = {
  'bills/negotiate': billNegotiation,
  'bills/negotiate/wizard': billNegotiationWizard,
  credit,
  'credit/simulator': creditSimulator,
  'financial-health': financialHealth,
};

function jsonResponse(status: number, message: string) {
  return new Response(JSON.stringify({ statusCode: status, message }), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('pages whose backend routes do not exist', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it.each(Object.entries(loaders))(
    '%s answers "not available yet" instead of an empty page',
    async (_name, load) => {
      global.fetch = vi.fn(async (url: string | URL | Request) =>
        jsonResponse(404, `Cannot GET ${new URL(String(url)).pathname}`),
      ) as typeof fetch;

      await expect(load({ locals: { accessToken: 't' } } as never)).rejects.toMatchObject({
        status: 501,
      });
    },
  );

  it.each(Object.entries(loaders))(
    '%s answers "not available yet" when the backend sends its HTML 404 page',
    async (_name, load) => {
      global.fetch = vi.fn(
        async (url: string | URL | Request) =>
          new Response(
            `<!DOCTYPE html><html><body><pre>Cannot GET ${new URL(String(url)).pathname}</pre></body></html>`,
            { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } },
          ),
      ) as typeof fetch;

      await expect(load({ locals: { accessToken: 't' } } as never)).rejects.toMatchObject({
        status: 501,
      });
    },
  );

  it.each(Object.entries(loaders))(
    '%s still renders its empty shell when the backend is only failing',
    async (_name, load) => {
      global.fetch = vi.fn(async () => jsonResponse(400, 'Bad request')) as typeof fetch;

      await expect(load({ locals: { accessToken: 't' } } as never)).resolves.toBeDefined();
    },
  );
});
