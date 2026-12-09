import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiClient } from './client.js';
import { ApiError, NetworkError } from './errors.js';

const BASE = 'http://api.test';
const PATIENT_ID = '737a2711-a82e-4414-ae6c-abfcc1f95d44';

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('api.fluids', () => {
  it('add() POSTs the input as JSON to the patient fluids path', async () => {
    const fetchMock = mockFetch(201, { id: 'x', amountMl: 250 });
    const api = createApiClient(BASE);

    await api.fluids.add(PATIENT_ID, { amountMl: 250 });

    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/v1/patients/${PATIENT_ID}/fluids`,
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ amountMl: 250 }) }),
    );
  });

  it('today() GETs the today path and returns the body', async () => {
    const today = { date: '2026-11-30', totalMl: 250, entries: [] };
    mockFetch(200, today);

    await expect(createApiClient(BASE).fluids.today(PATIENT_ID)).resolves.toEqual(today);
  });

  it('turns a 400 into ApiError with field errors', async () => {
    mockFetch(400, {
      message: 'Validation failed',
      errors: [{ field: 'amountMl', message: 'Miqdar ən azı 1 ml olmalıdır' }],
    });

    const error = await createApiClient(BASE)
      .fluids.add(PATIENT_ID, { amountMl: 0 })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      fieldErrors: [{ field: 'amountMl', message: 'Miqdar ən azı 1 ml olmalıdır' }],
    });
  });

  it('turns a failed fetch into NetworkError', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));

    await expect(createApiClient(BASE).fluids.today(PATIENT_ID)).rejects.toBeInstanceOf(NetworkError);
  });

  it('gives up on a server that never answers (wrong IP) instead of hanging', async () => {
    // A fetch that only ends when it is aborted.
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
          }),
      ),
    );
    await expect(createApiClient(BASE, { timeoutMs: 20 }).fluids.today(PATIENT_ID)).rejects.toBeInstanceOf(NetworkError);
  });
});
