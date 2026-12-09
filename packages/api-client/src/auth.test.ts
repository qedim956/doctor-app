import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiClient, type TokenStore } from './client.js';
import { ApiError, NetworkError } from './errors.js';
import type { AuthTokens } from './types.js';

const BASE = 'http://api.test';
const P = '737a2711-a82e-4414-ae6c-abfcc1f95d44';

class MemoryStore implements TokenStore {
  constructor(public tokens: AuthTokens | null = null) {}
  async get() {
    return this.tokens;
  }
  async set(t: AuthTokens) {
    this.tokens = t;
  }
  async clear() {
    this.tokens = null;
  }
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const session = (n: number) => ({
  accessToken: `access-${n}`,
  refreshToken: `refresh-${n}`,
  user: { id: 'u1', role: 'patient' },
});

type Call = { url: string; auth?: string; body?: unknown };

/** Fake API: "access-N" is valid only when N === validAccess; refresh "refresh-N" → session N+1. */
function fakeApi(opts: { validAccess: number; refreshOk?: boolean }) {
  const calls: Call[] = [];
  let valid = opts.validAccess;
  const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url: url.replace(`${BASE}/api/v1`, ''), auth: headers.get('Authorization') ?? undefined, body });

    if (url.endsWith('/auth/refresh')) {
      if (opts.refreshOk === false) return json(401, { message: 'Sessiya bitib' });
      const n = Number(String(body.refreshToken).split('-')[1]) + 1;
      valid = n;
      return json(200, session(n));
    }
    if (url.endsWith('/auth/login')) return json(200, session(1));
    if (url.endsWith('/auth/logout')) return new Response(null, { status: 204 });
    return headers.get('Authorization') === `Bearer access-${valid}`
      ? json(200, { ok: true })
      : json(401, { message: 'Daxil olmamısınız' });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock };
}

afterEach(() => vi.unstubAllGlobals());

describe('api-client auth', () => {
  it('login stores the tokens and later requests send the access token', async () => {
    const { calls } = fakeApi({ validAccess: 1 });
    const store = new MemoryStore();
    const api = createApiClient(BASE, { tokens: store });

    await api.auth.login({ email: 'a@b.az', password: 'x' });
    await api.fluids.today(P);

    expect(store.tokens).toEqual({ accessToken: 'access-1', refreshToken: 'refresh-1' });
    expect(calls[0].auth).toBeUndefined(); // login itself is sent without a token
    expect(calls[1].auth).toBe('Bearer access-1');
  });

  it('on 401 refreshes once, stores the rotated tokens and retries', async () => {
    const { calls } = fakeApi({ validAccess: 2 });
    const store = new MemoryStore({ accessToken: 'access-1', refreshToken: 'refresh-1' });
    const api = createApiClient(BASE, { tokens: store });

    await expect(api.fluids.today(P)).resolves.toEqual({ ok: true });

    expect(calls.map((c) => c.url)).toEqual([`/patients/${P}/fluids/today`, '/auth/refresh', `/patients/${P}/fluids/today`]);
    expect(store.tokens).toEqual({ accessToken: 'access-2', refreshToken: 'refresh-2' });
  });

  it('parallel 401s share ONE refresh (a second one would look like token theft)', async () => {
    const { calls } = fakeApi({ validAccess: 2 });
    const api = createApiClient(BASE, { tokens: new MemoryStore({ accessToken: 'access-1', refreshToken: 'refresh-1' }) });

    await Promise.all([api.fluids.today(P), api.labs.summary(P), api.patients.get(P)]);

    expect(calls.filter((c) => c.url === '/auth/refresh')).toHaveLength(1);
  });

  it('when refresh is rejected: clears tokens, calls onSessionExpired, throws 401', async () => {
    fakeApi({ validAccess: 99, refreshOk: false });
    const store = new MemoryStore({ accessToken: 'access-1', refreshToken: 'refresh-1' });
    const onSessionExpired = vi.fn();
    const api = createApiClient(BASE, { tokens: store, onSessionExpired });

    await expect(api.fluids.today(P)).rejects.toMatchObject({ status: 401 });
    expect(store.tokens).toBeNull();
    expect(onSessionExpired).toHaveBeenCalledOnce();
  });

  it('a 401 from login is a real answer: no refresh, no session-expired callback', async () => {
    const fetchMock = vi.fn(async () => json(401, { message: 'Email və ya parol yanlışdır' }));
    vi.stubGlobal('fetch', fetchMock);
    const onSessionExpired = vi.fn();
    const api = createApiClient(BASE, { tokens: new MemoryStore(), onSessionExpired });

    await expect(api.auth.login({ email: 'a@b.az', password: 'bad' })).rejects.toMatchObject({
      status: 401,
      message: 'Email və ya parol yanlışdır',
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('exposes the API error code (PASSWORD_CHANGE_REQUIRED)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(403, { statusCode: 403, message: 'Parolu dəyişin', code: 'PASSWORD_CHANGE_REQUIRED' })),
    );
    const error = await createApiClient(BASE, { tokens: new MemoryStore({ accessToken: 'a', refreshToken: 'r' }) })
      .fluids.today(P)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 403, code: 'PASSWORD_CHANGE_REQUIRED' });
  });

  it('offline during refresh is a NetworkError and keeps the tokens', async () => {
    let n = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        n++;
        if (n === 1) return json(401, {});
        throw new TypeError('offline');
      }),
    );
    const store = new MemoryStore({ accessToken: 'access-1', refreshToken: 'refresh-1' });
    const onSessionExpired = vi.fn();

    await expect(createApiClient(BASE, { tokens: store, onSessionExpired }).fluids.today(P)).rejects.toBeInstanceOf(
      NetworkError,
    );
    expect(store.tokens).not.toBeNull();
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('logout revokes on the server and clears local tokens, even if the server call fails', async () => {
    const { calls } = fakeApi({ validAccess: 1 });
    const store = new MemoryStore({ accessToken: 'access-1', refreshToken: 'refresh-1' });
    await createApiClient(BASE, { tokens: store }).auth.logout();
    expect(calls[0]).toMatchObject({ url: '/auth/logout', body: { refreshToken: 'refresh-1' } });
    expect(store.tokens).toBeNull();

    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
    const store2 = new MemoryStore({ accessToken: 'a', refreshToken: 'r' });
    await expect(createApiClient(BASE, { tokens: store2 }).auth.logout()).rejects.toBeInstanceOf(NetworkError);
    expect(store2.tokens).toBeNull();
  });

  it('autoRefresh: false sends the token but never refreshes or clears it', async () => {
    const { calls } = fakeApi({ validAccess: 2 });
    const store = new MemoryStore({ accessToken: 'access-1', refreshToken: 'refresh-1' });
    const onSessionExpired = vi.fn();
    const api = createApiClient(BASE, { tokens: store, autoRefresh: false, onSessionExpired });

    await expect(api.fluids.today(P)).rejects.toMatchObject({ status: 401 });
    expect(calls).toHaveLength(1);
    expect(calls[0].auth).toBe('Bearer access-1');
    expect(store.tokens).not.toBeNull();
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('without a token store it behaves like before (no auth header, no refresh)', async () => {
    const { calls } = fakeApi({ validAccess: 1 });
    await expect(createApiClient(BASE).fluids.today(P)).rejects.toMatchObject({ status: 401 });
    expect(calls).toHaveLength(1);
    expect(calls[0].auth).toBeUndefined();
  });
});
