'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { MapPin, MapPinOff, Shuffle } from 'lucide-react';

// `x` keeps the landmark inside the reel window when the photo is cropped on narrow screens.
const PLACES = [
  {
    name: 'Múlafossur waterfall',
    region: 'Gásadalur, Faroe Islands',
    coords: '62.11° N, 7.44° W',
    src: '/photos/faroe-islands.webp',
    x: '69%',
  },
  {
    name: 'Geirangerfjord',
    region: 'Sunnmøre, Norway',
    coords: '62.11° N, 7.09° E',
    src: '/photos/norwegian-fjords.webp',
    x: '100%',
  },
  {
    name: 'Sugarloaf Mountain',
    region: 'Rio de Janeiro, Brazil',
    coords: '22.95° S, 43.16° W',
    src: '/photos/rio-de-janeiro.webp',
    x: '74%',
  },
  {
    name: 'Eiffel Tower',
    region: 'Paris, France',
    coords: '48.86° N, 2.29° E',
    src: '/photos/paris-eiffel.webp',
    x: '76%',
  },
];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const loadPhoto = (src: string) => {
  const img = new window.Image();
  img.src = src;
  return img.decode().catch(() => undefined);
};

export function HeroReveal() {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([wait(1600), loadPhoto(PLACES[0].src)]).then(() => {
      if (active) setOpen(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const showNext = async () => {
    if (busy) return;
    setBusy(true);
    setOpen(false);
    const next = (index + 1) % PLACES.length;
    // Swap only once the crop has closed and the next photo is ready to paint.
    await Promise.all([wait(750), loadPhoto(PLACES[next].src)]);
    setIndex(next);
    await wait(1000);
    setOpen(true);
    setBusy(false);
  };

  const place = PLACES[index];

  return (
    <section
      className="hero relative h-svh min-h-[40rem] overflow-hidden"
      data-open={open}
      aria-labelledby="hero-title"
    >
      <div className="hero-photo absolute inset-0">
        {/* Below lg the text sits under the photo, so the photo fills only the part left clear */}
        <div className="absolute inset-x-0 top-0 h-[62%] lg:h-full">
          <Image
            key={place.src}
            src={place.src}
            alt={open ? `${place.name}, ${place.region}` : 'A travel reel with no location tagged'}
            fill
            priority={index === 0}
            sizes="100vw"
            className="object-cover"
            style={{ objectPosition: `${place.x} 50%` }}
          />
        </div>
        <div className="hero-scrim absolute inset-0" />
      </div>

      <p
        className="hero-untagged absolute flex items-center gap-1.5 rounded-full bg-onyx/80 px-2.5 py-1.5 text-xs font-medium"
        aria-hidden="true"
      >
        <MapPinOff className="size-3.5" /> No location
      </p>

      <div className="wrap relative flex h-full flex-col justify-end pb-8 lg:justify-center lg:pt-16 lg:pb-0">
        <div
          className="hero-place mb-auto pt-20 lg:absolute lg:right-10 lg:bottom-12 lg:mb-0 lg:pt-0 lg:text-right"
          aria-live="polite"
        >
          {open && (
            <>
              <p className="flex items-center gap-2 text-lg font-semibold [text-shadow:0_1px_12px_rgb(7_13_18/0.8)] lg:justify-end lg:text-2xl">
                <MapPin className="size-5 shrink-0" aria-hidden="true" /> {place.name}
              </p>
              <p className="mt-1 text-sm tabular-nums [text-shadow:0_1px_10px_rgb(7_13_18/0.9)] lg:text-base">
                {place.region}, <span className="whitespace-nowrap">{place.coords}</span>
              </p>
            </>
          )}
        </div>

        <div className="max-w-xl">
          <h1 id="hero-title" className="display text-[clamp(3.25rem,8.2vw,6rem)]">
            <span className="block">Drop a reel.</span>
            <span className="text-gradient-gold -mb-[0.15em] block pr-2 pb-[0.15em]">Find the place.</span>
          </h1>
          <p className="mt-5 max-w-[34ch] text-base text-pretty leading-relaxed lg:text-lg">
            Paste an Instagram Reel link. VAMO tells you where it was filmed and helps you plan the trip.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <Link href="/waitlist" className="btn btn-solid">
              Join the waitlist
            </Link>
            <button type="button" onClick={showNext} aria-disabled={busy} className="btn btn-line">
              <Shuffle className="size-4" aria-hidden="true" /> Show another place
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
