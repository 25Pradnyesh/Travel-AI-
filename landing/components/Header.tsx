import Image from 'next/image';
import Link from 'next/link';

const NAV = [
  { href: '/#how-it-works', label: 'How it works' },
  { href: '/#trip-plan', label: 'What you get' },
  { href: '/#status', label: 'What’s next' },
];

export function Header() {
  return (
    <header className="site-header fixed inset-x-0 top-0 z-50">
      <div className="wrap flex h-16 items-center justify-between gap-6 lg:h-20">
        <Link href="/" aria-label="VAMO home" className="shrink-0">
          <Image
            src="/brand/vamo-airplane-trail-logo.png"
            alt=""
            width={2172}
            height={724}
            priority
            className="-ml-6 h-11 w-auto lg:-ml-9 lg:h-14"
          />
        </Link>

        <nav aria-label="Main" className="ml-auto hidden items-center gap-8 text-[15px] font-medium md:flex">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="py-3 decoration-1 underline-offset-8 hover:underline">
              {item.label}
            </Link>
          ))}
        </nav>

        <Link href="/waitlist" className="btn btn-solid !min-h-11 shrink-0 !px-5">
          Join the waitlist
        </Link>
      </div>
    </header>
  );
}
