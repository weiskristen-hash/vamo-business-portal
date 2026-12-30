import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth.service';
import { runtimeConfig } from '../config/runtime-config';
import { Area } from '../models/event.model';
import { BusinessLocation, nearestArea } from '../models/business-location.model';

export interface GeocodeMatch {
  lat: number;
  lng: number;
  displayName: string;
  confidence: 'high' | 'medium';
  source: 'nominatim';
}

export interface PotentialDuplicateBusiness {
  id: string;
  name: string;
  city: string | null;
  address: string | null;
  matchType: 'exact' | 'similar';
  score: number;
}

export interface FlyerLocationSuggestion {
  location: BusinessLocation;
  matchedBy: string;
  confidence: 'high' | 'medium';
  isCurrentActive: boolean;
}

const DR_LAT_MIN = 17.4;
const DR_LAT_MAX = 20.1;
const DR_LNG_MIN = -72.1;
const DR_LNG_MAX = -68.2;

const STOP_WORDS = new Set([
  'the', 'and', 'bar', 'club', 'restaurant', 'restaurante', 'cafe', 'hotel', 'beach',
  'resort', 'lounge', 'pub', 'grill', 'kitchen', 'bistro', 'spa', 'studio', 'shop',
  'store', 'house', 'casa', 'villa', 'del', 'las', 'los', 'la', 'el', 'de', 'en',
  'rd', 'dr', 'dominican', 'republic', 'republica', 'dominicana',
]);

export function normalizeCompareText(value: string | null | undefined): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function isWithinDominicanRepublic(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= DR_LAT_MIN &&
    lat <= DR_LAT_MAX &&
    lng >= DR_LNG_MIN &&
    lng <= DR_LNG_MAX
  );
}

export function computeBusinessNameSimilarity(a: string, b: string): { matchType: 'exact' | 'similar' | null; score: number } {
  const normA = normalizeCompareText(a);
  const normB = normalizeCompareText(b);
  if (!normA || !normB || normA.length < 2 || normB.length < 2) {
    return { matchType: null, score: 0 };
  }
  if (normA === normB) {
    return { matchType: 'exact', score: 1 };
  }

  const tokensA = normA.split(' ').filter((t) => t.length >= 2);
  const tokensB = normB.split(' ').filter((t) => t.length >= 2);
  const distinctiveA = tokensA.filter((t) => !STOP_WORDS.has(t));
  const distinctiveB = tokensB.filter((t) => !STOP_WORDS.has(t));
  const useA = distinctiveA.length > 0 ? distinctiveA : tokensA;
  const useB = distinctiveB.length > 0 ? distinctiveB : tokensB;

  const setA = new Set(useA);
  const setB = new Set(useB);
  let overlap = 0;
  for (const t of setA) {
    if (setB.has(t)) overlap++;
  }
  const union = new Set([...setA, ...setB]).size;
  const jaccard = union > 0 ? overlap / union : 0;

  // Substring containment when brand name is >= 5 chars (e.g. "Beerteka" vs "Beerteka Las Terrenas")
  const shorter = normA.length <= normB.length ? normA : normB;
  const longer = normA.length <= normB.length ? normB : normA;
  const containsWhole =
    shorter.length >= 5 &&
    (longer.startsWith(shorter + ' ') || longer.endsWith(' ' + shorter) || longer.includes(' ' + shorter + ' '));

  if (containsWhole || jaccard >= 0.65) {
    return { matchType: 'similar', score: Math.max(jaccard, containsWhole ? 0.8 : 0) };
  }
  return { matchType: null, score: jaccard };
}

/**
 * Deterministically matches a flyer's extracted venue/title/description against a multi-location
 * owner's authorized locations without any extra AI call.
 */
export function matchFlyerToOwnedLocation(
  locations: readonly BusinessLocation[],
  flyerTexts: Array<string | null | undefined>,
  activeProviderId: string | null,
): FlyerLocationSuggestion | null {
  if (!Array.isArray(locations) || locations.length < 2) return null;
  const haystack = normalizeCompareText(flyerTexts.filter(Boolean).join(' '));
  if (!haystack) return null;

  // Find shared prefix tokens across all owned locations so we prioritize distinguishing branch words
  const allTokenSets = locations.map((l) => new Set(normalizeCompareText(l.name).split(' ').filter((t) => t.length >= 3)));
  const sharedBrandTokens = new Set<string>();
  if (allTokenSets.length > 1) {
    for (const tok of allTokenSets[0]) {
      if (allTokenSets.every((s) => s.has(tok))) {
        sharedBrandTokens.add(tok);
      }
    }
  }

  let best: { loc: BusinessLocation; score: number; matchedBy: string } | null = null;
  let runnerUpScore = 0;

  for (const loc of locations) {
    let score = 0;
    const matchedReasons: string[] = [];

    const normFull = normalizeCompareText(loc.name);
    if (normFull.length >= 4 && haystack.includes(normFull)) {
      score += 5;
      matchedReasons.push(loc.name);
    }

    // Distinguishing name tokens (e.g., "Cabarete", "Playa", "Punta Popy", "Centro")
    const uniqueTokens = normalizeCompareText(loc.name)
      .split(' ')
      .filter((t) => t.length >= 3 && !sharedBrandTokens.has(t) && !STOP_WORDS.has(t));
    for (const tok of uniqueTokens) {
      if (new RegExp(`\\b${tok}\\b`).test(haystack)) {
        score += 3;
        matchedReasons.push(tok);
      }
    }

    // City / destination match (e.g. "Las Terrenas/Samaná" -> ["las terrenas", "samana"])
    const cityParts = String(loc.city || '')
      .split(/[\\/,]+/)
      .map((p) => normalizeCompareText(p))
      .filter((p) => p.length >= 4);
    for (const part of cityParts) {
      if (haystack.includes(part)) {
        score += 2.5;
        matchedReasons.push(part);
      }
    }

    if (score > 0) {
      if (!best || score > best.score) {
        if (best) runnerUpScore = Math.max(runnerUpScore, best.score);
        best = { loc, score, matchedBy: matchedReasons[0] || loc.name };
      } else {
        runnerUpScore = Math.max(runnerUpScore, score);
      }
    }
  }

  if (!best || best.score < 2.5 || best.score <= runnerUpScore) {
    return null;
  }

  return {
    location: best.loc,
    matchedBy: best.matchedBy,
    confidence: best.score >= 5 ? 'high' : 'medium',
    isCurrentActive: Boolean(activeProviderId && best.loc.id === activeProviderId),
  };
}

@Injectable({
  providedIn: 'root',
})
export class LocationIntelligenceService {
  private readonly authService = inject(AuthService);

  /**
   * Geocodes a Dominican Republic address using OpenStreetMap Nominatim (never AI-generated coordinates).
   * Returns null if no reliable match is found inside the Dominican Republic.
   */
  async geocodeAddress(
    address: string,
    destination?: string | null,
    fetchFn: typeof fetch = fetch,
  ): Promise<GeocodeMatch | null> {
    const cleanAddr = (address || '').trim();
    const cleanDest = (destination || '').trim();
    if (!cleanAddr && !cleanDest) return null;

    const queries: Array<{ q: string; confidence: 'high' | 'medium' }> = [];
    if (cleanAddr && cleanDest && !normalizeCompareText(cleanAddr).includes(normalizeCompareText(cleanDest))) {
      queries.push({ q: `${cleanAddr}, ${cleanDest}, Dominican Republic`, confidence: 'high' });
    }
    if (cleanAddr) {
      queries.push({ q: `${cleanAddr}, Dominican Republic`, confidence: 'high' });
    }
    if (cleanDest) {
      queries.push({ q: `${cleanDest}, Dominican Republic`, confidence: 'medium' });
    }

    for (const attempt of queries) {
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=json&limit=3&countrycodes=do&addressdetails=1&q=${encodeURIComponent(attempt.q)}`;
        const res = await fetchFn(url, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) continue;
        const items = (await res.json()) as Array<{
          lat?: string;
          lon?: string;
          display_name?: string;
          class?: string;
          type?: string;
        }>;
        if (!Array.isArray(items) || items.length === 0) continue;

        for (const item of items) {
          const lat = Number(item.lat);
          const lng = Number(item.lon);
          if (!isWithinDominicanRepublic(lat, lng)) continue;
          const isBroadAdmin =
            item.class === 'boundary' && (item.type === 'administrative' || item.type === 'country');
          return {
            lat: Number(lat.toFixed(6)),
            lng: Number(lng.toFixed(6)),
            displayName: String(item.display_name || attempt.q),
            confidence: isBroadAdmin ? 'medium' : attempt.confidence,
            source: 'nominatim',
          };
        }
      } catch {
        // Try next fallback query
      }
    }

    return null;
  }

  /**
   * Matches an extracted destination name or geocoded coordinates to the best VAMO Area.
   */
  matchDestinationArea(
    destinationText: string | null | undefined,
    areas: readonly Area[],
    coords?: { lat: number; lng: number } | null,
  ): Area | null {
    if (!Array.isArray(areas) || areas.length === 0) return null;

    const normDest = normalizeCompareText(destinationText);
    if (normDest.length >= 3) {
      // Exact or token-contained match on Area name (e.g. "Las Terrenas" matches "Las Terrenas/Samaná")
      for (const area of areas) {
        const normArea = normalizeCompareText(area.name);
        if (!normArea) continue;
        if (normArea === normDest || normArea.includes(normDest) || normDest.includes(normArea)) {
          return area;
        }
        const subParts = String(area.name || '')
          .split(/[\\/,]+/)
          .map((p) => normalizeCompareText(p))
          .filter((p) => p.length >= 3);
        if (subParts.some((p) => normDest.includes(p) || p.includes(normDest))) {
          return area;
        }
      }
    }

    if (coords && isWithinDominicanRepublic(coords.lat, coords.lng)) {
      return nearestArea(areas, coords.lat, coords.lng);
    }

    return null;
  }

  /**
   * Checks Directus `providers` for potential duplicate businesses matching the entered name
   * (read-only; fails silently to [] if offline or unauthenticated).
   */
  async findPotentialDuplicateBusinesses(
    name: string,
    options: { city?: string | null; excludeProviderId?: string | null } = {},
    fetchFn: typeof fetch = fetch,
  ): Promise<PotentialDuplicateBusiness[]> {
    const trimmed = (name || '').trim();
    if (trimmed.length < 3) return [];

    // Extract strongest distinctive keyword for Directus _icontains prefilter
    const tokens = normalizeCompareText(trimmed)
      .split(' ')
      .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
    const searchTerm = (tokens[0] || trimmed.split(/\s+/)[0] || trimmed).slice(0, 40);
    if (searchTerm.length < 3) return [];

    try {
      const token = await this.authService.getToken();
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      const url =
        `${runtimeConfig.directusUrl}/items/providers` +
        `?fields=id,name,city,address,status` +
        `&filter[name][_icontains]=${encodeURIComponent(searchTerm)}` +
        `&limit=20`;

      const res = await fetchFn(url, {
        headers,
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) return [];
      const body = (await res.json()) as { data?: Array<{ id?: string; name?: string; city?: string; address?: string; status?: string }> };
      const rows = Array.isArray(body?.data) ? body.data : [];

      const matches: PotentialDuplicateBusiness[] = [];
      for (const row of rows) {
        if (!row?.id || !row?.name) continue;
        if (options.excludeProviderId && row.id === options.excludeProviderId) continue;
        if (row.status && ['archived', 'deleted'].includes(row.status.toLowerCase())) continue;

        const sim = computeBusinessNameSimilarity(trimmed, row.name);
        if (!sim.matchType) continue;

        // Slight score boost when city matches
        let score = sim.score;
        if (
          options.city &&
          row.city &&
          normalizeCompareText(row.city).includes(normalizeCompareText(options.city))
        ) {
          score = Math.min(1, score + 0.1);
        }

        matches.push({
          id: row.id,
          name: row.name,
          city: row.city || null,
          address: row.address || null,
          matchType: sim.matchType,
          score,
        });
      }

      return matches.sort((a, b) => b.score - a.score).slice(0, 3);
    } catch {
      return [];
    }
  }
}
