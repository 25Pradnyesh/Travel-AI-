import { withDeadline } from './deadline.ts';
import type { Place } from './types.ts';

type EnginePlace = {
  place_id?: string;
  name?: string;
  formatted_address?: string;
  city?: string | null;
  region?: string | null;
  country?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  rating?: number | null;
  photos?: { url: string }[];
  maps_url?: string;
  confidence?: number;
  confidence_level?: string;
};

function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function httpsUrl(value: unknown, base?: string): string | null {
  const input = clean(value);
  if (!input) return null;
  try {
    const url = new URL(input, base);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export async function analyzeReel(
  fetcher: typeof fetch,
  engineUrl: string,
  reelUrl: string,
  engineKey?: string,
): Promise<{ place: Place; area: string } | null> {
  const base = `${engineUrl.replace(/\/+$/, '')}/`;
  const data: { success?: boolean; best_guess?: EnginePlace | null } = await withDeadline(90_000, async (signal) => {
    const response = await fetcher(`${base}analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(engineKey && { 'X-Vamo-Bot-Key': engineKey }) },
      body: JSON.stringify({ reel_url: reelUrl }),
      signal,
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Engine request failed');
    }
    return await response.json();
  });
  const best = data?.best_guess;
  const name = clean(best?.name);
  if (!data?.success || !best || !name || (finite(best.confidence) ?? 0) < 50 ||
    clean(best.confidence_level).toUpperCase() === 'LOW') return null;

  const area = [...new Set([best.city, best.region, best.country].map(clean).filter(Boolean))]
    .join(', ');
  const address = clean(best.formatted_address) || area || null;
  const query = [name, address].filter(Boolean).join(', ');
  const rating = finite(best.rating);
  const photo = Array.isArray(best.photos)
    ? best.photos.map((item) => httpsUrl(item?.url, base)).find(Boolean) ?? null
    : null;

  return {
    area: area || address || '',
    place: {
      place_id: clean(best.place_id) || name,
      name,
      formatted_address: address,
      latitude: finite(best.latitude),
      longitude: finite(best.longitude),
      rating: rating === null ? null : Number(Math.max(0, Math.min(5, rating)).toFixed(2)),
      photo_url: photo,
      maps_url: httpsUrl(best.maps_url) ||
        `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`,
    },
  };
}
