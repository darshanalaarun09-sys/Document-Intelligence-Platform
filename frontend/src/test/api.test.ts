import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, request, setStoredToken, setUnauthorizedHandler } from '../lib/api';

describe('API client', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setUnauthorizedHandler(null);
    setStoredToken(null);
  });

  it('attaches bearer token only on authenticated calls', async () => {
    setStoredToken('my-jwt');
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 })));

    await request('/api/auth/me');
    expect((fetchSpy.mock.calls[0][1]?.headers as Record<string, string>).Authorization).toBe(
      'Bearer my-jwt',
    );

    await request('/api/auth/config', { auth: false });
    expect((fetchSpy.mock.calls[1][1]?.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('handles 204 responses without parsing JSON', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
    const result = await request('/api/documents/1', { method: 'DELETE' });
    expect(result).toBeUndefined();
  });

  it('throws ApiError with server detail on failure', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ detail: 'Document not found.' }), { status: 404 }),
    );
    await expect(request('/api/documents/99')).rejects.toMatchObject({
      name: 'ApiError',
      status: 404,
      message: 'Document not found.',
    });
  });

  it('calls unauthorized handler on 401', async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    setStoredToken('expired');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ detail: 'Not authenticated.' }), { status: 401 }),
    );

    await expect(request('/api/auth/me')).rejects.toBeInstanceOf(ApiError);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('reports network errors with a friendly message', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(request('/api/auth/me')).rejects.toMatchObject({
      status: 0,
      message: expect.stringMatching(/Unable to reach the server/i),
    });
  });
});
