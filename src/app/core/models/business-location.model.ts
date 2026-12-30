import { Area } from './event.model';

/** One business (location) a login manages, as the "Provider - List Locations" flow returns it. */
export interface BusinessLocation {
  id: string;
  name: string;
  logo: string | null;
  city: string | null;
  status: string | null;
  role: 'owner' | 'manager';
}

/** "Mosquito · Cabarete", adding the city only when the location name does not already include it. */
export function locationLabel(loc: Pick<BusinessLocation, 'name' | 'city'>): string {
  const name = (loc.name || '').trim();
  // Area names can read "Las Terrenas\Samana": keep the town name only
  const city = (loc.city ?? '').split(/[\\/]/)[0].trim();
  return city && !name.toLowerCase().includes(city.toLowerCase()) ? `${name} · ${city}` : name;
}

/**
 * Extracts the brand prefix of an existing location name as the starting point for a new branch:
 * "Mosquito · Las Terrenas" -> "Mosquito ", "Mosquito Cabarete" (city Cabarete) -> "Mosquito ".
 */
export function brandPrefix(name: string, city?: string | null): string {
  const trimmed = (name || '').trim();
  if (!trimmed) return '';
  const beforeSeparator = trimmed.split(/\s+[·|–—-]\s+/)[0].trim();
  let brand = beforeSeparator !== trimmed ? beforeSeparator : trimmed;
  if (brand === trimmed && city) {
    const cleanCity = city.split(/[\\/]/)[0].trim();
    if (cleanCity) {
      const escaped = cleanCity.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const withoutCity = brand.replace(new RegExp(`\\s*${escaped}\\s*$`, 'i'), '').trim();
      if (withoutCity) brand = withoutCity;
    }
  }
  return brand ? `${brand} ` : '';
}

/** Finds the nearest destination Area to a lat/lng pin using squared planar distance (fast & accurate within DR). */
export function nearestArea(areas: readonly Area[], lat: number, lng: number): Area | null {
  if (!Array.isArray(areas) || areas.length === 0 || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  const cosLat = Math.cos((lat * Math.PI) / 180);
  let best: Area | null = null;
  let bestDist = Infinity;

  for (const area of areas) {
    const aLat = Number(area.latitude);
    const aLng = Number(area.longitude);
    if (!Number.isFinite(aLat) || !Number.isFinite(aLng)) continue;
    const dLat = aLat - lat;
    const dLng = (aLng - lng) * cosLat;
    const dist = dLat * dLat + dLng * dLng;
    if (dist < bestDist) {
      bestDist = dist;
      best = area;
    }
  }

  return best ?? areas[0] ?? null;
}
