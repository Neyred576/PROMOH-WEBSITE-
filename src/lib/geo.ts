/**
 * Kenya Geolocation, Distance & Dispatch Utilities
 * Centered on Kenya only (Nairobi default, KES currency).
 */

export interface Coordinates {
  lat: number;
  lng: number;
}

// Default center: Nairobi CBD, Kenya
export const KENYA_DEFAULT_CENTER: Coordinates = {
  lat: -1.2921,
  lng: 36.8219,
};

// Known Kenya cities, counties & major estates for instant zero-API coordinate resolution
export const KENYA_LOCATIONS: Record<string, Coordinates> = {
  nairobi: { lat: -1.2921, lng: 36.8219 },
  "nairobi cbd": { lat: -1.2864, lng: 36.8172 },
  westlands: { lat: -1.2673, lng: 36.8111 },
  kilimani: { lat: -1.2896, lng: 36.7828 },
  kileleshwa: { lat: -1.2788, lng: 36.7767 },
  lavington: { lat: -1.2782, lng: 36.7623 },
  karen: { lat: -1.3189, lng: 36.7095 },
  "lang'ata": { lat: -1.3514, lng: 36.7429 },
  langata: { lat: -1.3514, lng: 36.7429 },
  "south b": { lat: -1.3106, lng: 36.8358 },
  "south c": { lat: -1.3193, lng: 36.8247 },
  "upper hill": { lat: -1.2981, lng: 36.8141 },
  parklands: { lat: -1.2627, lng: 36.8185 },
  kasarani: { lat: -1.2244, lng: 36.8965 },
  roysambu: { lat: -1.2185, lng: 36.8869 },
  eastleigh: { lat: -1.2764, lng: 36.8511 },
  embakasi: { lat: -1.3204, lng: 36.8962 },
  donholm: { lat: -1.2944, lng: 36.8878 },
  buruburu: { lat: -1.2856, lng: 36.8781 },
  runda: { lat: -1.2189, lng: 36.8135 },
  gigiri: { lat: -1.2336, lng: 36.8124 },
  muthaiga: { lat: -1.2512, lng: 36.8342 },
  kahawa: { lat: -1.1864, lng: 36.9306 },
  ruaka: { lat: -1.2094, lng: 36.7834 },
  kiambu: { lat: -1.1714, lng: 36.8356 },
  ruiru: { lat: -1.1469, lng: 36.9606 },
  juja: { lat: -1.1026, lng: 37.0144 },
  thika: { lat: -1.0332, lng: 37.0693 },
  kikuyu: { lat: -1.2469, lng: 36.6639 },
  limuru: { lat: -1.1128, lng: 36.6426 },
  ngong: { lat: -1.3614, lng: 36.6562 },
  rongai: { lat: -1.3965, lng: 36.7436 },
  "ongata rongai": { lat: -1.3965, lng: 36.7436 },
  kiserian: { lat: -1.4258, lng: 36.6897 },
  syokimau: { lat: -1.3627, lng: 36.9327 },
  mlolongo: { lat: -1.3879, lng: 36.9412 },
  kitengela: { lat: -1.4746, lng: 36.9609 },
  "athi river": { lat: -1.4563, lng: 36.9784 },
  machakos: { lat: -1.5177, lng: 37.2634 },
  mombasa: { lat: -4.0435, lng: 39.6682 },
  nyali: { lat: -4.0279, lng: 39.7082 },
  bamburi: { lat: -3.9877, lng: 39.7277 },
  likoni: { lat: -4.0872, lng: 39.6619 },
  diani: { lat: -4.2798, lng: 39.5944 },
  ukunda: { lat: -4.2877, lng: 39.5666 },
  kilifi: { lat: -3.6305, lng: 39.8499 },
  malindi: { lat: -3.2192, lng: 40.1169 },
  kisumu: { lat: -0.0917, lng: 34.768 },
  nakuru: { lat: -0.3031, lng: 36.08 },
  naivasha: { lat: -0.7172, lng: 36.431 },
  eldoret: { lat: 0.5143, lng: 35.2698 },
  nyeri: { lat: -0.4197, lng: 36.9553 },
  meru: { lat: 0.0463, lng: 37.6559 },
  nanyuki: { lat: 0.0062, lng: 37.0725 },
  kakamega: { lat: 0.2827, lng: 34.7519 },
  kisii: { lat: -0.6817, lng: 34.7667 },
  kitale: { lat: 1.0157, lng: 35.0062 },
  kericho: { lat: -0.3677, lng: 35.2831 },
  embu: { lat: -0.5311, lng: 37.4506 },
  garissa: { lat: -0.4532, lng: 39.6461 },
  lamu: { lat: -2.2717, lng: 40.902 },
  voi: { lat: -3.3961, lng: 38.5561 },
  bungoma: { lat: 0.5635, lng: 34.5606 },
  narok: { lat: -1.0783, lng: 35.8601 },
  nyahururu: { lat: 0.0369, lng: 36.3642 },
  "kenya": { lat: -1.2921, lng: 36.8219 },
};

export const POPULAR_KENYA_LOCATIONS = [
  "Nairobi",
  "Westlands",
  "Kilimani",
  "Mombasa",
  "Kisumu",
  "Nakuru",
  "Eldoret",
  "Thika",
  "Kiambu",
  "Rongai",
];

/** Haversine great-circle distance in kilometers between two GPS points */
export function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/** Human-readable distance string */
export function formatDistance(km: number): string {
  if (!Number.isFinite(km) || km < 0) return "";
  if (km < 1) {
    const meters = Math.max(50, Math.round((km * 1000) / 50) * 50);
    return `${meters} m away`;
  }
  return `${km.toFixed(1)} km away`;
}

/** Realistic urban/road travel time estimate in minutes (~25 km/h average) */
export function estimateTravelMinutes(km: number): number {
  if (!Number.isFinite(km) || km <= 0) return 3;
  return Math.max(3, Math.round((km / 25) * 60));
}

/**
 * Deterministic ~250m privacy offset for public map markers before booking
 * so providers' exact home coordinates aren't exposed publicly.
 */
export function getApproximateCoordinates(
  lat: number,
  lng: number,
  seedId: string
): Coordinates {
  let hash = 0;
  for (let i = 0; i < seedId.length; i++) {
    hash = (hash * 31 + seedId.charCodeAt(i)) | 0;
  }
  const angle = ((Math.abs(hash) % 360) * Math.PI) / 180;
  const radiusDeg = 0.0022; // ~240 meters
  return {
    lat: lat + Math.sin(angle) * radiusDeg,
    lng: lng + Math.cos(angle) * radiusDeg,
  };
}

/** Match known Kenya town/estate names from a free-text location string */
export function resolveCoordinatesFromText(locationText?: string): Coordinates | null {
  if (!locationText || !locationText.trim()) return null;
  const normalized = locationText.toLowerCase();

  // Check longest matching place names first (e.g. "ongata rongai" before "rongai", "nairobi cbd" before "nairobi")
  const keys = Object.keys(KENYA_LOCATIONS).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    if (normalized.includes(key)) {
      return KENYA_LOCATIONS[key];
    }
  }
  return null;
}

/** Resolve best available coordinates for a provider doc */
export function resolveProviderCoordinates(provider: {
  id: string;
  latitude?: number;
  longitude?: number;
  location?: string;
}): Coordinates | null {
  if (
    typeof provider.latitude === "number" &&
    typeof provider.longitude === "number" &&
    !isNaN(provider.latitude) &&
    !isNaN(provider.longitude)
  ) {
    return { lat: provider.latitude, lng: provider.longitude };
  }
  return resolveCoordinatesFromText(provider.location);
}

/** Geocode a Kenya address string via Nominatim (restricted to Kenya), with instant local fallback */
export async function geocodeKenyaAddress(addressQuery: string): Promise<Coordinates | null> {
  const localMatch = resolveCoordinatesFromText(addressQuery);
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&countrycodes=ke&limit=1&q=${encodeURIComponent(
        addressQuery
      )}`,
      {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        const lat = parseFloat(data[0].lat);
        const lng = parseFloat(data[0].lon);
        if (!isNaN(lat) && !isNaN(lng)) return { lat, lng };
      }
    }
  } catch {
    // Fallback to local dictionary
  }
  return localMatch;
}

/** Reverse geocode GPS coordinates to a readable Kenyan neighborhood/city */
export async function reverseGeocodeKenya(lat: number, lng: number): Promise<string> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=16`,
      {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);
    if (res.ok) {
      const data = await res.json();
      const addr = data?.address;
      if (addr) {
        const area =
          addr.suburb ||
          addr.neighbourhood ||
          addr.quarter ||
          addr.road ||
          addr.town ||
          addr.village;
        const city = addr.city || addr.county || addr.state || "Kenya";
        if (area && city && area !== city) {
          return `${area}, ${city}`;
        }
        return area || city || "Kenya";
      }
    }
  } catch {
    // Fallback to nearest known Kenya place
  }

  let closestName = "Nairobi, Kenya";
  let closestDist = Infinity;
  for (const [name, coords] of Object.entries(KENYA_LOCATIONS)) {
    if (name === "kenya") continue;
    const d = calculateDistanceKm(lat, lng, coords.lat, coords.lng);
    if (d < closestDist) {
      closestDist = d;
      closestName = `${name.replace(/\b\w/g, (c) => c.toUpperCase())}, Kenya`;
    }
  }
  return closestName;
}

/** Request current GPS coordinates from the browser */
export function getCurrentBrowserLocation(): Promise<Coordinates> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      reject(new Error("Geolocation is not supported by your browser."));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error("Location permission denied. Please allow location access in your browser."));
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          reject(new Error("Location information is unavailable right now."));
        } else {
          reject(new Error("Could not get your GPS location in time. Please try again."));
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  });
}
