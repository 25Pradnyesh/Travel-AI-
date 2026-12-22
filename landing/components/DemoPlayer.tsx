'use client';

import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';

// `start` is the second in vamo-app-preview.mp4 where each step begins.
const STEPS = [
  {
    start: 0,
    title: 'Paste the reel link',
    body: 'Copy the link from Instagram and drop it into VAMO. The reel needs to be public.',
  },
  {
    start: 5.1,
    title: 'VAMO finds the place',
    body: 'It checks the scenery, landmarks, signs and caption, then matches them to a real spot on the map.',
  },
  {
    start: 12.7,
    title: 'Plan the trip',
    body: 'See when to go, how long to stay and what a day costs. Save it, or open directions.',
  },
];

export function DemoPlayer() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const userPaused = useRef(false);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);

  // Play only while on screen, and never against a reduced-motion setting or the visitor's own pause.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    userPaused.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) video.pause();
        else if (!userPaused.current) video.play().catch(() => undefined);
      },
      { threshold: 0.35 }
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  const play = () => {
    userPaused.current = false;
    videoRef.current?.play().catch(() => undefined);
  };

  const toggle = () => {
    if (!playing) return play();
    userPaused.current = true;
    videoRef.current?.pause();
  };

  const jumpTo = (i: number) => {
    if (!videoRef.current) return;
    videoRef.current.currentTime = STEPS[i].start;
    setStep(i);
    play();
  };

  return (
    <div className="grid items-center gap-12 lg:grid-cols-[1fr_auto] lg:gap-24">
      <div>
        <h2 id="how-it-works-title" className="title text-[clamp(2.5rem,5.4vw,4.75rem)]">
          From reel to trip <em>in three steps</em>
        </h2>
        <ol className="mt-10 max-w-xl lg:mt-14">
          {STEPS.map((item, i) => {
            const active = i === step;
            return (
              <li key={item.title} className="border-t border-white/20 last:border-b">
                <button
                  type="button"
                  onClick={() => jumpTo(i)}
                  aria-current={active ? 'step' : undefined}
                  className="group flex w-full cursor-pointer gap-5 py-6 text-left"
                >
                  <span
                    className={`w-8 shrink-0 font-serif text-4xl leading-none italic transition-colors duration-200 ${active ? 'text-sky' : 'text-white/70'}`}
                  >
                    {i + 1}
                  </span>
                  <span>
                    <span
                      className={`block text-xl font-semibold transition-colors duration-200 group-hover:text-white ${active ? 'text-white' : 'text-white/70'}`}
                    >
                      {item.title}
                    </span>
                    <span className="mt-1.5 block leading-relaxed text-white/70">{item.body}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="relative mx-auto w-[min(18rem,78vw)]">
        <div className="overflow-hidden rounded-[2.5rem] border-[6px] border-[#2b3c4d] bg-ink shadow-[0_2rem_4rem_-1rem_rgb(0_0_0/0.7)]">
          <video
            ref={videoRef}
            className="aspect-[9/20] w-full object-cover"
            muted
            loop
            playsInline
            preload="none"
            poster="/videos/vamo-app-poster.webp"
            src="/videos/vamo-app-preview.mp4"
            aria-label="Screen recording of VAMO identifying Jeju Island from an Instagram Reel link"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onTimeUpdate={(e) => {
              const now = e.currentTarget.currentTime;
              setStep(STEPS.filter((s) => now >= s.start - 0.1).length - 1);
            }}
          />
        </div>
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? 'Pause demo' : 'Play demo'}
          className="btn btn-glass mx-auto mt-5 !flex"
        >
          {playing ? <Pause className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
          {playing ? 'Pause' : 'Play'}
        </button>
      </div>
    </div>
  );
}
