import { Injectable } from '@angular/core';

export type GiphyProviderTab = 'bundled' | 'emoji' | 'gifs' | 'stickers';
export type GiphySubCategory = 'trending' | 'favorites';

export interface GiphyMediaItem {
  id: string;
  title: string;
  previewUrl: string;
  animatedUrl: string;
  width: number;
  height: number;
  attribution: string;
}

export interface GiphySearchPage {
  items: GiphyMediaItem[];
  count: number;
  totalCount: number;
  offset: number;
  hasMore: boolean;
  attribution: string;
}

export class GiphyProxyError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'GiphyProxyError';
  }
}

export const GIPHY_UNAVAILABLE_MSG = 'GIFs are unavailable right now. Bundled stickers still work.';
export const GIPHY_RATE_LIMIT_MSG = 'Too many searches. Try again in a minute.';

@Injectable({ providedIn: 'root' })
export class GiphyService {
  async fetchMedia(params: {
    kind: 'gifs' | 'stickers' | 'emoji';
    query?: string;
    limit?: number;
    offset?: number;
    signal?: AbortSignal;
  }): Promise<GiphySearchPage> {
    const rawQuery = (params.query ?? '').trim();
    const cleanQuery =
      params.kind === 'emoji'
        ? rawQuery
          ? /\bemoji\b/i.test(rawQuery)
            ? rawQuery
            : `emoji ${rawQuery}`
          : 'emoji'
        : rawQuery;
    const limit = Math.min(30, Math.max(1, params.limit ?? 18));
    const offset = Math.min(4999, Math.max(0, params.offset ?? 0));

    const path =
      params.kind === 'stickers' || params.kind === 'emoji'
        ? cleanQuery
          ? '/api/giphy/stickers/search'
          : '/api/giphy/stickers/trending'
        : cleanQuery
          ? '/api/giphy/search'
          : '/api/giphy/trending';

    const qs = new URLSearchParams();
    if (cleanQuery) qs.set('q', cleanQuery.slice(0, 60));
    qs.set('limit', String(limit));
    qs.set('offset', String(offset));

    let res: Response;
    try {
      res = await fetch(`${path}?${qs.toString()}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: params.signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      throw new GiphyProxyError(503, 'NETWORK_ERROR', GIPHY_UNAVAILABLE_MSG);
    }

    if (!res.ok) {
      if (res.status === 429) {
        throw new GiphyProxyError(429, 'RATE_LIMITED', GIPHY_RATE_LIMIT_MSG);
      }
      if (res.status === 400) {
        try {
          const payload = (await res.json()) as { message?: string };
          throw new GiphyProxyError(400, 'INVALID_QUERY', payload.message || 'Please refine your search.');
        } catch (parseErr) {
          if (parseErr instanceof GiphyProxyError) throw parseErr;
        }
      }
      throw new GiphyProxyError(res.status, 'UPSTREAM_UNAVAILABLE', GIPHY_UNAVAILABLE_MSG);
    }

    const data = (await res.json()) as GiphySearchPage;
    return {
      items: Array.isArray(data.items) ? data.items : [],
      count: typeof data.count === 'number' ? data.count : 0,
      totalCount: typeof data.totalCount === 'number' ? data.totalCount : 0,
      offset: typeof data.offset === 'number' ? data.offset : offset,
      hasMore: Boolean(data.hasMore),
      attribution: data.attribution || 'Powered by GIPHY',
    };
  }
}
