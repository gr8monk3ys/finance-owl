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

  it('never lets the status/error exemption unmask a key that is secret on its own', () => {
    const event = scrubEvent({
      extra: {
        token_error_code: 't',
        otp_status_code: 'o',
        password_errorCode: 'p',
        status_code: 500,
        errorCode: 'E1',
      },
    });
    const span = scrubSpan({ name: 'GET /', attributes: { 'http.response.status_code': 200 } });

    expect(event.extra).toEqual({
      token_error_code: F,
      otp_status_code: F,
      password_errorCode: F,
      status_code: 500,
      errorCode: 'E1',
    });
    expect(span.attributes).toEqual({ 'http.response.status_code': 200 });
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

  it('does not leak query secrets nested after ? or =, or percent-encoded', () => {
    const cases = ['/x?next=/reset?token=S1', 'next=%2Freset%3Ftoken%3DS2', 'a=b=token=S3'];
    for (const c of cases) expect(scrubUrl(c)).not.toMatch(/S\d/);
    expect(scrubUrl('a=b=token=S3')).toBe(`a=b=token=${F}`);
    expect(decodeURIComponent(scrubUrl('next=%2Freset%3Ftoken%3DS2'))).toBe(
      `next=/reset?token=${F}`,
    );

    const asObject = scrubEvent({
      request: { query_string: { next: '%2Freset%3Ftoken%3DS2', a: 'b=token=S3' } },
    });
    const asPairs = scrubEvent({
      request: {
        query_string: [
          ['next', '/reset?token=S1'],
          ['a', 'b=token=S3'],
        ],
      },
    });
    const asString = scrubEvent({
      request: { query_string: 'next=%2Freset%3Ftoken%3DS2&a=b=token=S3' },
    });
    for (const e of [asObject, asPairs, asString]) expect(JSON.stringify(e)).not.toMatch(/S\d/);
    expect(scrubUrl('/bids?next=%2Fbids%3Fpage%3D2')).toBe('/bids?next=%2Fbids%3Fpage%3D2');
  });

  it('masks a secret value whole, = and ? included, up to the next &', () => {
    expect(scrubUrl('token=ab=cd')).toBe(`token=${F}`);
    expect(scrubUrl('token=ab?x=1')).toBe(`token=${F}`);
    expect(scrubUrl('code=a=b&next=ok')).toBe(`code=${F}&next=ok`);
    expect(scrubUrl('/cb?code=a=b&next=ok#top')).toBe(`/cb?code=${F}&next=ok#top`);
  });

  it('handles deeply nested query values without throwing or leaking', () => {
    const deep = `${'a='.repeat(10_000)}token=S1`;
    expect(() => scrubUrl(deep)).not.toThrow();
    expect(scrubUrl(deep)).not.toMatch(/S1/);
    expect(
      JSON.stringify(scrubEvent({ request: { url: `https://x.example/?${deep}` } })),
    ).not.toMatch(/S1/);
    // Under the length cap the nested secret is reached and masked, not just cut off.
    expect(scrubUrl(`${'a='.repeat(3_000)}token=S1`)).toMatch(/token=\[Filtered\]$/);

    let layered = 'token=S4';
    for (let i = 0; i < 5; i++) layered = encodeURIComponent(`a=${layered}`);
    expect(scrubUrl(`next=${layered}`)).not.toMatch(/S4/);
  });

  it('decodes and masks an encoded secret next to a plain nested pair', () => {
    expect(scrubUrl('next=/x?a=1%26token%3DS2')).not.toMatch(/S2/);
    expect(scrubUrl('next=/x?code=c1&b=1%26token%3DS2')).not.toMatch(/S2|c1/);
  });

  it('returns a fully redacted minimal event when scrubbing throws', () => {
    const event = {
      platform: 'javascript',
      release: 'r1',
      environment: 'production',
      message: 'token=S5',
      exception: { values: [{ type: 'TypeError', value: 'fetch /x?token=S5' }] },
      extra: {
        get boom(): never {
          throw new Error('getter');
        },
      },
    };
    expect(scrubEvent(event)).toEqual({
      platform: 'javascript',
      release: 'r1',
      environment: 'production',
      exception: { values: [{ type: 'TypeError' }] },
    });

    const crumb = {
      category: 'fetch',
      level: 'info',
      timestamp: 1,
      get data(): never {
        throw new Error('getter');
      },
    };
    expect(scrubBreadcrumb(crumb)).toEqual({
      timestamp: 1,
      category: 'fetch',
      level: 'info',
      message: F,
    });

    const span = {
      trace_id: 't',
      span_id: 's',
      name: 'GET /?token=S5',
      status: 'ok',
      is_segment: true,
      start_timestamp: 1,
      get attributes(): never {
        throw new Error('getter');
      },
    };
    expect(JSON.stringify(scrubSpan(span))).not.toMatch(/S5/);
    expect(scrubSpan(span).name).toBe(F);
  });

  it('does not let a malformed escape hide an encoded secret', () => {
    expect(scrubUrl('next=%2Freset%3Ftoken%3DSECRET1%E0')).not.toMatch(/SECRET1/);
    expect(scrubUrl('next=%2Freset%3Ftoken%3DSECRET1%E0&page=2')).not.toMatch(/SECRET1/);
  });

  it('does not expose an encoded secret when truncating mid-escape', () => {
    const tail = '&next=%2Freset%3Ftoken%3DSECRET2%E2%82%AC';
    for (const offset of [1, 2]) {
      const cutAt = tail.indexOf('%E2') + offset;
      const long = `a=${'x'.repeat(8192 - 2 - cutAt)}${tail}`;
      const out = scrubUrl(long);
      expect(out).not.toMatch(/SECRET2/);
      expect(out.length).toBeLessThan(8300);
    }
  });
});
