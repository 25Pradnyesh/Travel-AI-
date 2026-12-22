'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import { ArrowLeft, ArrowRight, MapPin, MapPinOff } from 'lucide-react';

// `x` keeps the landmark in view when the landscape photo is cropped to a tall card.
const PLACES = [
  { name: 'Geirangerfjord', region: 'Sunnmøre, Norway', src: '/photos/norwegian-fjords.webp', x: '82%' },
  { name: 'Sugarloaf Mountain', region: 'Rio de Janeiro, Brazil', src: '/photos/rio-de-janeiro.webp', x: '66%' },
  { name: 'Múlafossur waterfall', region: 'Gásadalur, Faroe Islands', src: '/photos/faroe-islands.webp', x: '69%' },
  { name: 'Eiffel Tower', region: 'Paris, France', src: '/photos/paris-eiffel.webp', x: '68%' },
  { name: 'Moorea', region: 'French Polynesia', src: '/photos/moorea-island.webp', x: '90%' },
];
const N = PLACES.length;
const HALF = Math.floor(N / 2);

export function PlaceFan() {
  const [index, setIndex] = useState(HALF);
  const startX = useRef(0);
  const dragged = useRef(false);

  const move = (by: number) => setIndex((i) => (i + by + N) % N);
  const place = PLACES[index];

  return (
    <div role="group" aria-label="Example places">
      <ul
        className="fan"
        onPointerDown={(e) => {
          startX.current = e.clientX;
          dragged.current = false;
        }}
        onPointerUp={(e) => {
          const dx = e.clientX - startX.current;
          if (Math.abs(dx) < 40) return;
          dragged.current = true;
          move(dx < 0 ? 1 : -1);
        }}
      >
        {PLACES.map((p, i) => {
          const offset = ((i - index + HALF + N) % N) - HALF;
          const front = offset === 0;
          return (
            <li
              key={p.name}
              className="fan-card"
              style={{ '--offset': offset, '--depth': Math.abs(offset) } as React.CSSProperties}
            >
              <button
                type="button"
                onClick={() => {
                  if (!dragged.current) setIndex(i);
                  dragged.current = false;
                }}
                aria-label={front ? `${p.name}, ${p.region}` : `Show example ${i + 1} of ${N}`}
                aria-current={front || undefined}
                className="group relative block size-full cursor-pointer overflow-hidden rounded-[1.75rem] text-left text-white"
              >
                <Image
                  src={p.src}
                  alt=""
                  fill
                  sizes="60vw"
                  draggable={false}
                  className="object-cover"
                  style={{ objectPosition: `${p.x} 50%` }}
                />
                <span
                  className={`absolute top-4 left-4 flex items-center gap-1.5 rounded-full bg-ink/75 px-3 py-1.5 text-[13px] font-medium transition-opacity duration-300 ${front ? 'opacity-0' : ''}`}
                >
                  <MapPinOff className="size-3.5" aria-hidden="true" /> No location
                </span>
                <span
                  className={`absolute inset-x-0 bottom-0 bg-linear-to-t from-ink/90 to-transparent px-5 pt-20 pb-5 transition-opacity duration-500 ${front ? '' : 'opacity-0'}`}
                >
                  <span className="flex items-start gap-1.5 text-xl leading-tight font-semibold">
                    <MapPin className="mt-0.5 size-5 shrink-0" aria-hidden="true" /> {p.name}
                  </span>
                  <span className="mt-1 block pl-6.5 text-[15px] text-white/85">{p.region}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="mt-8 flex items-center justify-center gap-4">
        <button type="button" onClick={() => move(-1)} aria-label="Previous place" className="round-btn">
          <ArrowLeft className="size-5" aria-hidden="true" />
        </button>
        <p aria-live="polite" className="w-52 text-center text-[15px] font-medium">
          {place.name}
        </p>
        <button type="button" onClick={() => move(1)} aria-label="Next place" className="round-btn">
          <ArrowRight className="size-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
