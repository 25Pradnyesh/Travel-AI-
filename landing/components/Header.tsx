import Image from 'next/image';
import Link from 'next/link';

const NAV = [
  { href: '/#how-it-works', label: 'How it works' },
  { href: '/#trip-plan', label: 'What you get' },
  { href: '/#status', label: 'What’s next' },
];

/** `overPhoto` starts the bar clear and fills it in once the page scrolls. */
export function Header({ overPhoto = false }: { overPhoto?: boolean }) {
  return (
    <header
      className="site-header fixed inset-x-3 top-3 z-50 rounded-full text-white"
      data-over-photo={overPhoto || undefined}
    >
      <div className="flex h-16 items-center justify-between gap-2 pr-2.5 pl-5 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:pl-7">
        <Link href="/" aria-label="VAMO home" className="shrink-0 justify-self-start">
          <Image
            src="/brand/vamo-airplane-trail-logo.png"
            alt=""
            width={2172}
            height={724}
            priority
            className="-ml-5 h-10 w-auto sm:h-11 lg:-ml-6 lg:h-12"
          />
        </Link>

        <nav aria-label="Main" className="ml-auto hidden items-center gap-8 pr-6 text-[15px] font-medium md:flex lg:ml-0 lg:pr-0">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="py-3 decoration-1 underline-offset-8 hover:underline">
              {item.label}
            </Link>
          ))}
        </nav>

        <Link href="/waitlist" className="btn btn-white !min-h-11 shrink-0 whitespace-nowrap justify-self-end !px-5">
          Join the waitlist
        </Link>
      </div>
    </header>
  );
}
