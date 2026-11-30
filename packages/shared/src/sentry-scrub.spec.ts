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

  it('masks keys ending in code or containing otp, but keeps status and error codes', () => {
    const event = scrubEvent({
      extra: {
        code: 'c',
        otpCode: '1',
        verificationCode: '2',
        reset_code: '3',
        otp: '4',
        user: 'u1',
      },
      contexts: {
        response: { status_code: 500, statusCode: 500 },
        err: { error_code: 'E1', errorCode: 'E2' },
      },
    });
    const span = scrubSpan({
      name: 'GET /',
      attributes: { 'http.response.status_code': 200, 'http.status_code': 200 },
    });

    expect(event.extra).toEqual({
      code: F,
      otpCode: F,
      verificationCode: F,
      reset_code: F,
      otp: F,
      user: 'u1',
    });
    expect(event.contexts).toEqual({
      response: { status_code: 500, statusCode: 500 },
      err: { error_code: 'E1', errorCode: 'E2' },
    });
    expect(span.attributes).toEqual({ 'http.response.status_code': 200, 'http.status_code': 200 });
  });

  it('filters query secrets in request.url, breadcrumb url/to/from, span url.full/http.url and transaction names', () => {
    const url = (path: string) =>
      `https://finance-owl.example${path}?refresh_token=s1&code=c1&page=2`;
    const clean = (path: string) =>
      `https://finance-owl.example${path}?refresh_token=${F}&code=${F}&page=2`;
    const input = {
      transaction: 'GET /cb?code=c1',
      request: { url: url('/cb') },
      breadcrumbs: [
        { category: 'fetch', data: { url: url('/api/x') } },
        { category: 'navigation', data: { from: url('/a'), to: url('/b') } },
      ],
    };
    const event = scrubEvent(input);
    const span = scrubSpan({
      name: 'GET /cb?code=c1',
      attributes: { 'url.full': url('/cb'), 'http.url': url('/cb') },
    });
    const crumb = scrubBreadcrumb({ data: { from: url('/a'), to: url('/b') } });

    expect(event.transaction).toBe(`GET /cb?code=${F}`);
    expect(event.request.url).toBe(clean('/cb'));
    expect(event.breadcrumbs[0]?.data).toEqual({ url: clean('/api/x') });
    expect(event.breadcrumbs[1]?.data).toEqual({ from: clean('/a'), to: clean('/b') });
    expect(crumb.data).toEqual({ from: clean('/a'), to: clean('/b') });
    expect(span).toEqual({
      name: `GET /cb?code=${F}`,
      attributes: { 'url.full': clean('/cb'), 'http.url': clean('/cb') },
    });
  });
});
