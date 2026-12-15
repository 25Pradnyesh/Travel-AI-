import React from 'react';
import Image from 'next/image';

const STEPS = [
  {
    num: '1',
    title: 'Paste the reel link',
    desc: 'Saw a place in an Instagram Reel with no location tag? Copy the link and paste it into VAMO.',
    src: '/images/app-screens/1-discovery.webp',
    alt: 'VAMO home screen with the field for pasting an Instagram Reel link',
  },
  {
    num: '2',
    title: 'VAMO finds the place',
    desc: 'It reads the video’s frames, on-screen text and caption, then names the place with a photo and a map pin.',
    src: '/images/app-screens/3-destination.webp',
    alt: 'VAMO result screen identifying Jeju Island, South Korea, with a photo and summary',
  },
  {
    num: '3',
    title: 'Plan the trip',
    desc: 'See the usual weather month by month, a daily budget, and places worth visiting nearby.',
    src: '/images/app-screens/4-dossier.webp',
    alt: 'VAMO trip screen with monthly weather and daily budget tiers',
  },
];

export function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      className="w-full max-w-6xl mx-auto px-5 sm:px-6 pt-24 pb-20 sm:pt-32 scroll-mt-20"
      aria-labelledby="how-it-works-title"
    >
      <div className="max-w-2xl mb-14 sm:mb-20">
        <h2
          id="how-it-works-title"
          className="font-serif italic text-4xl sm:text-6xl text-[#fbf4e3] leading-[1.05] text-balance"
        >
          From a reel to a trip in three steps.
        </h2>
        <p className="text-[#cfc8b8] text-base sm:text-lg mt-4 leading-relaxed">
          No geotag needed. VAMO works out where the video was filmed.
        </p>
      </div>

      <ol className="grid grid-cols-1 md:grid-cols-3 gap-14 md:gap-8 lg:gap-12">
        {STEPS.map((step) => (
          <li key={step.num} className="flex flex-col">
            <div className="relative w-full max-w-[210px] md:max-w-[260px] mx-auto md:mx-0 aspect-[9/19.5] rounded-[36px] p-2 bg-[#121c27] border border-[#fbf4e3]/15 shadow-[0_24px_48px_-16px_rgba(0,0,0,0.8)]">
              <div className="relative w-full h-full rounded-[29px] overflow-hidden bg-[#070d12]">
                <Image
                  src={step.src}
                  alt={step.alt}
                  fill
                  className="object-cover object-top"
                  sizes="260px"
                  loading="lazy"
                />
              </div>
            </div>

            <div className="mt-7 max-w-[34ch] mx-auto md:mx-0 text-center md:text-left">
              <h3 className="text-lg font-semibold text-[#fbf4e3] flex items-baseline gap-3 justify-center md:justify-start">
                <span className="font-serif italic text-3xl text-[#e0c896] leading-none" aria-hidden="true">
                  {step.num}
                </span>
                {step.title}
              </h3>
              <p className="text-sm sm:text-[15px] text-[#cfc8b8] mt-2 leading-relaxed">{step.desc}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
