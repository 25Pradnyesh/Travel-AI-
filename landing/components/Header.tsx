'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';

const NAV = [
  { href: '/#how-it-works', label: 'How it works' },
  { href: '/#trip-plan', label: 'What you get' },
  { href: '/#status', label: 'What’s next' },
];

/** Glass bar that takes its colours from what is behind it. Mark full-width dark panels with `data-dark`. */
export function Header({ overPhoto = false }: { overPhoto?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const [tone, setTone] = useState(overPhoto ? 'clear' : 'light');

  useEffect(() => {
    const panels = document.querySelectorAll('[data-dark]');
    const update = () => {
      const bar = ref.current!.getBoundingClientRect();
      // Dark only when a panel covers the whole bar; the light bar stays readable over a mix.
      const dark = [...panels].some((panel) => {
        const { top, bottom } = panel.getBoundingClientRect();
        return top <= bar.top && bottom >= bar.bottom;
      });
      setTone(!dark ? 'light' : window.scrollY < 8 ? 'clear' : 'dark');
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  return (
    <header
      ref={ref}
      className="site-header fixed inset-x-3 top-3 z-50 rounded-full"
      data-tone={tone}
    >
      <div className="flex h-16 items-center justify-between gap-2 pr-2.5 pl-5 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:pl-7">
        <Link href="/" aria-label="VAMO home" className="shrink-0 justify-self-start">
          <Image
            src="/brand/vamo-airplane-trail-logo.png"
            alt=""
            width={2172}
            height={724}
            priority
            className="site-logo -ml-5 h-10 w-auto sm:h-11 lg:-ml-6 lg:h-12"
          />
        </Link>

        <nav aria-label="Main" className="ml-auto hidden items-center gap-8 pr-6 text-sm font-medium md:flex lg:ml-0 lg:pr-0">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="py-3 decoration-1 underline-offset-8 hover:underline">
              {item.label}
            </Link>
          ))}
        </nav>

        <Link href="/waitlist" className="btn site-cta !min-h-11 shrink-0 whitespace-nowrap justify-self-end !px-5">
          Join the waitlist
        </Link>
      </div>
    </header>
  );
}
