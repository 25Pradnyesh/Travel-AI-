'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Menu } from 'lucide-react';

// No waitlist or "How it works" here: the page already shows both, and the bar is always on screen.
const NAV = [
  { href: '/#trip-plan', label: 'What you get' },
  { href: '/#status', label: 'What’s next' },
  { href: '/#questions', label: 'Questions' },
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
      <div className="flex h-16 items-center justify-between pr-2.5 pl-5 lg:pl-7">
        <Link href="/" aria-label="VAMO home" className="shrink-0">
          <Image
            src="/brand/vamo-airplane-trail-logo.png"
            alt=""
            width={2172}
            height={724}
            priority
            className="site-logo -ml-5 h-10 w-auto sm:h-11 lg:-ml-6 lg:h-12"
          />
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-8 pr-5 text-sm font-medium md:flex">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="py-3 decoration-1 underline-offset-8 hover:underline">
              {item.label}
            </Link>
          ))}
        </nav>

        <button
          type="button"
          popoverTarget="site-menu"
          aria-label="Menu"
          className="grid size-11 cursor-pointer place-items-center md:hidden"
        >
          <Menu className="size-5" aria-hidden="true" />
        </button>
        <nav id="site-menu" popover="auto" aria-label="Menu" className="site-menu p-2 md:hidden">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={(e) => e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover()}
              className="block rounded-2xl px-4 py-3 text-lg font-medium active:bg-mist"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
