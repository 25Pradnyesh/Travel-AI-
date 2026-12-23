'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { MapPin, Pause, Play } from 'lucide-react';

// `x` keeps the landmark in view when the landscape photo is cropped to a tall card.
const PLACES = [
  { name: 'Geirangerfjord', region: 'Sunnmøre, Norway', src: '/photos/norwegian-fjords.webp', x: '82%' },
  { name: 'Sugarloaf Mountain', region: 'Rio de Janeiro, Brazil', src: '/photos/rio-de-janeiro.webp', x: '66%' },
  { name: 'Múlafossur waterfall', region: 'Gásadalur, Faroe Islands', src: '/photos/faroe-islands.webp', x: '69%' },
  { name: 'Eiffel Tower', region: 'Paris, France', src: '/photos/paris-eiffel.webp', x: '68%' },
  { name: 'Moorea', region: 'French Polynesia', src: '/photos/moorea-island.webp', x: '90%' },
];
const N = PLACES.length;
const VISIBLE = 2; // cards shown on each side of the front one
// Hidden cards wait past each end, enough for a tap on the outermost card to bring two in.
const SLOTS = Array.from({ length: 4 * VISIBLE + 1 }, (_, i) => i - 2 * VISIBLE);
const AUTOPLAY_MS = 2800;
const placeAt = (slot: number) => PLACES[((slot % N) + N) % N];

export function PlaceFan() {
  // Counts on without wrapping, so a card leaves at one end and another enters at the other
  // instead of one card crossing the whole stack.
  const [index, setIndex] = useState(VISIBLE);
  const [playing, setPlaying] = useState(false);
  const fan = useRef<HTMLUListElement>(null);
  const userPaused = useRef(false);
  const startX = useRef(0);
  const dragged = useRef(false);

  const move = (by: number) => setIndex((i) => i + by);
  const place = placeAt(index);

  // Play only while on screen, and never against a reduced-motion setting or the visitor's own pause.
  useEffect(() => {
    if (!fan.current) return;
    userPaused.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const observer = new IntersectionObserver(
      ([entry]) => setPlaying(entry.isIntersecting && !userPaused.current),
      { threshold: 0.35 }
    );
    observer.observe(fan.current);
    return () => observer.disconnect();
  }, []);

  // Restarts on every move, so a card the visitor picks gets its full time in front.
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      // Hold still for keyboard users: the card they are on must not slide away.
      if (!fan.current?.querySelector(':focus-visible')) setIndex((i) => i + 1);
    }, AUTOPLAY_MS);
    return () => clearInterval(timer);
  }, [playing, index]);

  const toggle = () => {
    userPaused.current = playing;
    setPlaying(!playing);
  };

  return (
    <div role="group" aria-label="Example places">
      <ul
        ref={fan}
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
        {SLOTS.map((offset) => {
          const slot = index + offset;
          const p = placeAt(slot);
          const front = offset === 0;
          const depth = Math.abs(offset);
          const hidden = depth > VISIBLE;
          return (
            <li
              key={slot}
              inert={hidden}
              className={`fan-card ${hidden ? 'opacity-0' : ''}`}
              style={{ '--offset': offset, '--depth': depth } as React.CSSProperties}
            >
              <button
                type="button"
                onClick={() => {
                  if (!dragged.current) setIndex(slot);
                  dragged.current = false;
                }}
                aria-label={`${p.name}, ${p.region}`}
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
                  className={`absolute top-4 max-w-20 rounded-xl bg-ink/75 px-2.5 py-1.5 text-xs leading-tight font-medium transition-opacity md:max-w-[62%] ${front ? 'opacity-0 duration-0' : 'duration-300'} ${offset < 0 ? 'right-[27%] md:right-auto md:left-4' : 'left-[27%] md:right-4 md:left-auto'}`}
                >
                  {p.name}
                </span>
                <span
                  className={`absolute inset-x-0 bottom-0 bg-linear-to-t from-ink/90 to-transparent px-5 pt-20 pb-5 transition-opacity duration-500 ${front ? '' : 'opacity-0'}`}
                >
                  <span className="flex items-start gap-1.5 text-xl leading-tight font-semibold">
                    <MapPin className="mt-0.5 size-5 shrink-0" aria-hidden="true" /> {p.name}
                  </span>
                  <span className="mt-1 block pl-6.5 text-sm text-white/85">{p.region}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <p aria-live={playing ? 'off' : 'polite'} className="sr-only">
        {place.name}
      </p>
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? 'Pause places' : 'Play places'}
        className="round-btn mx-auto mt-8"
      >
        {playing ? <Pause className="size-5" aria-hidden="true" /> : <Play className="size-5" aria-hidden="true" />}
      </button>
    </div>
  );
}
