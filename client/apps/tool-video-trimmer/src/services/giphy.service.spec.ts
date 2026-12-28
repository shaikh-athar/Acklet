import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GIPHY_RATE_LIMIT_MSG,
  GIPHY_UNAVAILABLE_MSG,
  GiphyProxyError,
  GiphyService,
} from './giphy.service';

describe('GiphyService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls backend proxy trending & search endpoints without sending API keys from browser', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        items: [
          {
            id: 'g1',
            title: 'Celebrate',
            previewUrl: '/api/giphy/media/g1?kind=preview',
            animatedUrl: '/api/giphy/media/g1?kind=animated',
            width: 200,
            height: 200,
            attribution: 'Powered by GIPHY',
          },
        ],
        count: 1,
        totalCount: 50,
        offset: 0,
        hasMore: true,
        attribution: 'Powered by GIPHY',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const svc = new GiphyService();
    const res = await svc.fetchMedia({ kind: 'gifs', query: 'celebrate', limit: 18, offset: 0 });
    expect(res.items).toHaveLength(1);
    expect(res.hasMore).toBe(true);

    const calledUrl = fetchMock.mock.calls[0][0] as string;
    expect(calledUrl).toBe('/api/giphy/search?q=celebrate&limit=18&offset=0');
    expect(calledUrl).not.toContain('api_key');

    await svc.fetchMedia({ kind: 'stickers', limit: 10, offset: 10 });
    expect(fetchMock.mock.calls[1][0]).toBe('/api/giphy/stickers/trending?limit=10&offset=10');
  });

  it('maps 429 rate-limit and 502/network errors to user-friendly messages', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
      })
    );
    const svc = new GiphyService();
    await expect(svc.fetchMedia({ kind: 'gifs', query: 'cats' })).rejects.toMatchObject({
      status: 429,
      message: GIPHY_RATE_LIMIT_MSG,
    });

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(svc.fetchMedia({ kind: 'stickers' })).rejects.toBeInstanceOf(GiphyProxyError);
    await expect(svc.fetchMedia({ kind: 'stickers' })).rejects.toMatchObject({
      message: GIPHY_UNAVAILABLE_MSG,
    });
  });
});
