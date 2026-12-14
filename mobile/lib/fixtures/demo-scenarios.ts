/**
 * VAMO Mobile — Offline In-App Demo Mode Scenarios
 *
 * Provides 3 rich pre-analyzed golden destination dossiers:
 * 1. Jeju Island, South Korea (Volcanic Island & UNESCO World Heritage)
 * 2. Rome, Italy (Ancient Imperial Capital & Colosseum)
 * 3. Kyoto, Japan (Imperial Cultural Capital & Historic Monuments)
 *
 * Fully backed by live-fetched data in `demo-scenarios.json`:
 * - Coordinates & addresses from OpenStreetMap Nominatim (1 req/s, APP_CONTACT User-Agent)
 * - Area, elevation, and heritage year from Wikidata (single elevation source: Wikidata)
 * - Monthly temperature ranges and rainfall averages from Open-Meteo Historical Archive (2021-2025)
 * - 3-tier budget model from World Bank ICP price-level ratios (labeled "model estimate")
 * - Ratings & review counts omitted (no authoritative free source)
 * - Zero fake photo attributions on user's personal bundled photos
 */

import { AnalysisResponse } from '@/types/analysis';
import demoDataRaw from './demo-scenarios.json';

export interface DemoScenario {
  id: 'jeju' | 'rome' | 'kyoto';
  name: string;
  regionCountry: string;
  badge: string;
  sourceUrl: string;
  primaryPlaceId: string;
  primaryPlaceName: string;
  bundledPhotoAsset: any;
  sources_audit?: {
    coordinates: { source: string; fetched_at: string; osm_id: number | null };
    wikidata: { source: string; fetched_at: string; area_km2: number | null; elevation_m: number | null; heritage_year: number | null };
    climate: { source: string | null; fetched_at: string | null };
    budget: { source: string; basis: string };
  };
  data: AnalysisResponse;
}

const TIER_LABELS = { budget: 'Budget', mid_range: 'Mid-range', comfortable: 'Comfortable' } as const;

/**
 * demo-scenarios.json was generated with the old budget shape (daily_total_*, per-tier currency).
 * Map it to the current BudgetModel the results screen reads (total_*, local_currency),
 * otherwise Results crashes in demo mode.
 */
function normalizeBudgetModel(model: any): any {
  if (!model?.tiers?.budget || model.tiers.budget.total_local != null) return model;
  const tiers: any = {};
  for (const key of Object.keys(TIER_LABELS) as (keyof typeof TIER_LABELS)[]) {
    const t = model.tiers[key];
    tiers[key] = {
      name: TIER_LABELS[key],
      style: model.assumed_style?.[key] ?? '',
      total_usd: t.daily_total_usd,
      total_local: t.daily_total_local,
      total_inr: t.daily_total_inr,
      breakdown_usd: t.breakdown_usd,
      breakdown_local: t.breakdown_local,
      breakdown_inr: t.breakdown_inr,
    };
  }
  return {
    ...model,
    tiers,
    local_currency: model.local_currency ?? model.tiers.budget.currency,
    per_person: model.per_person ?? true,
    accommodation_included: model.accommodation_included ?? true,
  };
}

const raw = Object.fromEntries(
  Object.entries(demoDataRaw as Record<string, any>).map(([id, scenario]) => {
    const ti = scenario.data?.travel_intelligence;
    if (!ti?.budget_model) return [id, scenario];
    return [id, { ...scenario, data: { ...scenario.data, travel_intelligence: { ...ti, budget_model: normalizeBudgetModel(ti.budget_model) } } }];
  })
) as Record<'jeju' | 'rome' | 'kyoto', any>;

export const DEMO_SCENARIOS: Record<'jeju' | 'rome' | 'kyoto', DemoScenario> = {
  jeju: {
    ...raw.jeju,
    bundledPhotoAsset: require('@/assets/backgrounds/jeju_island.webp'),
  },
  rome: {
    ...raw.rome,
    bundledPhotoAsset: require('@/assets/backgrounds/rome_colosseum.webp'),
  },
  kyoto: {
    ...raw.kyoto,
    bundledPhotoAsset: require('@/assets/backgrounds/cherry_blossom_pagoda.webp'),
  },
};
