import { resolveDestinationImage } from '@/lib/atmosphere/imagery-resolver';

// Tiny event bus: saving a place anywhere in the app shows the travel-stamp overlay.
export interface StampInfo {
  name: string;
  region?: string;
  /** Remote URL or bundled image module. */
  photo?: string | number | null;
}

type StampListener = (stamp: StampInfo) => void;
const listeners = new Set<StampListener>();

export function showStamp(stamp: StampInfo): void {
  listeners.forEach((listener) => listener(stamp));
}

export function subscribeToStamps(listener: StampListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Last part of an address, e.g. "…, Jeju-do, South Korea" → "South Korea". */
export function regionFromAddress(address?: string): string | undefined {
  const parts = address
    ?.split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  return parts && parts.length > 1 ? parts[parts.length - 1] : undefined;
}

interface StampablePlace {
  id: string;
  name: string;
  address?: string;
  photo?: string;
}

export interface PlaceGeo {
  city?: string | null;
  region?: string | null;
  country?: string | null;
}

/** Builds a stamp for a saved place; geo (e.g. the original BestGuess) improves country and photo. */
export function stampFromPlace(place: StampablePlace, geo: PlaceGeo = {}): StampInfo {
  return {
    name: place.name,
    region: geo.country || regionFromAddress(place.address),
    // Destinations often show a bundled offline photo, which never reaches the save input.
    photo:
      place.photo ||
      resolveDestinationImage({
        place_id: place.id,
        name: place.name,
        city: geo.city ?? undefined,
        region: geo.region ?? undefined,
        country: geo.country ?? undefined,
        heroPhotoUrl: null,
      }),
  };
}
