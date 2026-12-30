import { describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import {
  LocationIntelligenceService,
  computeBusinessNameSimilarity,
  isWithinDominicanRepublic,
  matchFlyerToOwnedLocation,
} from './location-intelligence.service';
import { AuthService } from './auth.service';
import { BusinessLocation } from '../models/business-location.model';
import { Area } from '../models/event.model';

describe('LocationIntelligenceService & Deterministic Matching', () => {
  const sampleAreas: Area[] = [
    { id: 'area-lt', name: 'Las Terrenas/Samaná', slug: 'las-terrenas', emoji: '🌴', latitude: 19.3175, longitude: -69.5422 },
    { id: 'area-cab', name: 'Cabarete', slug: 'cabarete', emoji: '🏄', latitude: 19.7498, longitude: -70.4083 },
    { id: 'area-pc', name: 'Punta Cana', slug: 'punta-cana', emoji: '🏖️', latitude: 18.5601, longitude: -68.3725 },
  ];

  const sampleLocations: BusinessLocation[] = [
    { id: 'loc-lt', name: 'Beerteka Las Terrenas', logo: null, city: 'Las Terrenas/Samaná', status: 'published', role: 'owner' },
    { id: 'loc-cab', name: 'Beerteka Cabarete', logo: null, city: 'Cabarete', status: 'published', role: 'owner' },
  ];

  it('validates Dominican Republic bounding box cleanly', () => {
    expect(isWithinDominicanRepublic(19.3175, -69.5422)).toBe(true);
    expect(isWithinDominicanRepublic(40.7128, -74.006)).toBe(false);
  });

  it('detects exact and similar duplicate business names', () => {
    expect(computeBusinessNameSimilarity('Beerteka', 'beerteka').matchType).toBe('exact');
    expect(computeBusinessNameSimilarity('Beerteka', 'Beerteka Las Terrenas').matchType).toBe('similar');
    expect(computeBusinessNameSimilarity('Beerteka', 'Mosquito Boutique Hotel').matchType).toBeNull();
  });

  it('matches a flyer to the right owned location for multi-location accounts', () => {
    const suggestion = matchFlyerToOwnedLocation(
      sampleLocations,
      ['Beerteka Cabarete Beachfront', 'Last Day of 2026 Party', '2x1 craft beers all night in Cabarete'],
      'loc-lt',
    );
    expect(suggestion).not.toBeNull();
    expect(suggestion?.location.id).toBe('loc-cab');
    expect(suggestion?.isCurrentActive).toBe(false);
  });

  it('geocodes DR addresses via Nominatim and matches VAMO destination area', async () => {
    TestBed.configureTestingModule({
      providers: [
        LocationIntelligenceService,
        { provide: AuthService, useValue: { getToken: vi.fn().mockResolvedValue('tok') } },
      ],
    });
    const service = TestBed.inject(LocationIntelligenceService);
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify([{ lat: '19.3212', lon: '-69.5411', display_name: 'Calle Duarte, Las Terrenas, RD', class: 'highway', type: 'residential' }]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const match = await service.geocodeAddress('Calle Duarte', 'Las Terrenas', mockFetch as unknown as typeof fetch);
    expect(match).not.toBeNull();
    expect(match?.lat).toBeCloseTo(19.3212, 3);
    expect(match?.confidence).toBe('high');

    const area = service.matchDestinationArea('Las Terrenas', sampleAreas, { lat: match!.lat, lng: match!.lng });
    expect(area?.id).toBe('area-lt');
  });
});
