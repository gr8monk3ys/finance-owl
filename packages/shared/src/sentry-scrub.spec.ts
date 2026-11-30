import { describe, expect, it } from 'vitest';
import { scrubBreadcrumb, scrubEvent, scrubSpan, scrubUrl } from './sentry-scrub';

const F = '[Filtered]';

describe('sentry scrub', () => {
  it('removes body, cookies and auth headers, and masks secret and account keys', () => {
    const event = scrubEvent({
      request: {
        url: 'https://finance-owl.example/auth/login?redirect=%2Fdashboard',
        data: '{"email":"a@b.test","password":"hunter2"}',
        cookies: { access_token: 'jwt' },
        headers: {
          Authorization: 'Bearer abc',
          cookie: 'access_token=jwt',
          'set-cookie': 'refresh_token=r',
          'user-agent': 'ua',
        },
      },
      extra: {
        password: 'hunter2',
        plaid: { plaidAccessToken: 'access-sandbox-1', institution: 'Chase' },
        transfer: { accountNumber: '1111', routing_number: '0210', amount: 12 },
      },
      contexts: { response: { status_code: 500 } },
    });

    expect(event.request.data).toBeUndefined();
    expect(event.request.cookies).toBeUndefined();
    expect(event.request.headers).toEqual({ 'user-agent': 'ua' });
    expect(event.extra).toEqual({
      password: F,
      plaid: { plaidAccessToken: F, institution: 'Chase' },
      transfer: { accountNumber: F, routing_number: F, amount: 12 },
    });
    expect(event.contexts).toEqual({ response: { status_code: 500 } });
  });

  it('leaves no secret anywhere in a server error event: request_path, exception, message, tags', () => {
    const secret = 'tok_LEAK_42';
    const event = scrubEvent({
      message: `GET /api/auth/reset?token=${secret} failed`,
      exception: {
        values: [{ type: 'Error', value: `fetch /api/x?access_token=${secret} → 500` }],
      },
      contexts: { nextjs: { request_path: `/auth/setup?token=${secret}`, router_kind: 'kit' } },
      tags: { 'http.url': `https://api.example/api/plaid/oauth?code=${secret}&state=s1` },
      request: { url: `https://finance-owl.example/auth/setup?token=${secret}` },
      breadcrumbs: [
        { category: 'navigation', data: { from: '/', to: `/x?refresh_token=${secret}` } },
      ],
    });
    expect(JSON.stringify(event)).not.toContain(secret);
    expect(event.contexts.nextjs.router_kind).toBe('kit');
  });

  it('scrubs span names and URL attributes', () => {
    const span = scrubSpan({
      name: 'GET /auth/setup?token=abc',
      attributes: {
        'url.full': 'https://x.example/cb?code=abc&state=def&page=2',
        'http.target': '/cb?code=abc',
        'http.method': 'GET',
      },
    });
    expect(span).toEqual({
      name: `GET /auth/setup?token=${F}`,
      attributes: {
        'url.full': `https://x.example/cb?code=${F}&state=${F}&page=2`,
        'http.target': `/cb?code=${F}`,
        'http.method': 'GET',
      },
    });
  });

  it('scrubs fetch breadcrumbs and leaves ordinary URLs alone', () => {
    expect(scrubBreadcrumb({ data: { url: '/api/x?api_key=k&page=2' } }).data).toEqual({
      url: `/api/x?api_key=${F}&page=2`,
    });
    expect(scrubUrl('/transactions?category=food&statement=1&month=3')).toBe(
      '/transactions?category=food&statement=1&month=3',
    );
  });

  it('scrubs class instances, Errors and cycles without throwing', () => {
    class PlaidLink {
      institution = 'Chase';
      accessToken = 'access-sandbox-1';
      password = 'hunter2';
    }
    const err = Object.assign(new Error('GET /api/x?token=tok_err failed'), { apiKey: 'k' });
    const data: Record<string, unknown> = { url: '/x?token=t' };
    data.self = data;

    const event = scrubEvent({ extra: { link: new PlaidLink(), err } });
    const crumb = scrubBreadcrumb({ data });

    expect(event.extra.link).toEqual({ institution: 'Chase', accessToken: F, password: F });
    expect(event.extra.err).toMatchObject({ message: `GET /api/x?token=${F} failed`, apiKey: F });
    expect(crumb.data).toEqual({ url: `/x?token=${F}`, self: '[Circular]' });
    expect(JSON.stringify(event)).not.toContain('hunter2');
  });

  it('scrubs request.query_string as a string, an object and [key, value] pairs', () => {
    const asString = scrubEvent({
      request: { query_string: 'code=c1&sig=s1&page=2&refresh_token=t1' },
    });
    const asObject = scrubEvent({
      request: { query_string: { code: 'c1', key: 'k1', sig: 's1', page: '2' } },
    });
    const asPairs = scrubEvent({
      request: {
        query_string: [
          ['token', 't1'],
          ['Signature', 's1'],
          ['page', '2'],
        ],
      },
    });

    expect(asString.request.query_string).toBe(`code=${F}&sig=${F}&page=2&refresh_token=${F}`);
    expect(asObject.request.query_string).toEqual({ code: F, key: F, sig: F, page: '2' });
    expect(asPairs.request.query_string).toEqual([
      ['token', F],
      ['Signature', F],
      ['page', '2'],
    ]);
  });

  it('masks a key named code but keeps status_code', () => {
    const event = scrubEvent({
      extra: { code: 'oauth_c1', authCode: 'a1' },
      contexts: { response: { status_code: 500 } },
    });
    expect(event.extra).toEqual({ code: F, authCode: F });
    expect(event.contexts).toEqual({ response: { status_code: 500 } });
  });
});
