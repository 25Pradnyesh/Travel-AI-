'use client';

import { useState } from 'react';

// What the app shows for Jeju Island in the demo video, in thousands of KRW per person.
const PARTS = ['Room', 'Food', 'Getting around', 'Activities', 'Extras'];
const TIERS = [
  { name: 'Budget', costs: [21, 15, 5, 5, 2] },
  { name: 'Mid-range', costs: [62, 33, 12, 9, 9] },
  { name: 'Comfortable', costs: [143, 66, 24, 19, 16] },
];
const MAX = 143;

export function DailyCost() {
  const [tier, setTier] = useState(1);
  const { costs } = TIERS[tier];
  const total = costs.reduce((sum, c) => sum + c, 0);

  return (
    <>
      <div className="flex rounded-full bg-white p-1" role="group" aria-label="Spending level">
        {TIERS.map((t, i) => (
          <button
            key={t.name}
            type="button"
            aria-pressed={i === tier}
            onClick={() => setTier(i)}
            className={`min-h-11 flex-1 cursor-pointer rounded-full px-1 text-sm font-medium whitespace-nowrap transition-colors duration-200 sm:text-[15px] ${i === tier ? 'bg-ink text-white' : 'hover:bg-mist'}`}
          >
            {t.name}
          </button>
        ))}
      </div>

      <p className="mt-7" aria-live="polite">
        <span className="text-4xl font-medium sm:text-5xl tracking-[-0.04em] tabular-nums">KRW {total},000</span>
        <span className="mt-1.5 block text-ink-dim">a day per person</span>
      </p>

      <dl className="mt-7 space-y-3.5 text-[15px]">
        {PARTS.map((part, i) => (
          <div key={part} className="grid grid-cols-[7.5rem_1fr_3.75rem] items-center gap-3">
            <dt>{part}</dt>
            <dd aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-white">
              <div
                className="cost-bar h-full origin-left rounded-full bg-lake"
                style={{ transform: `scaleX(${costs[i] / MAX})` }}
              />
            </dd>
            <dd className="text-right font-medium tabular-nums">{costs[i]},000</dd>
          </div>
        ))}
      </dl>
      <p className="mt-6 text-sm leading-relaxed text-ink-dim">
        Estimates from national prices. Flights, visas and insurance are extra.
      </p>
    </>
  );
}
