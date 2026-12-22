import Link from 'next/link';
import { CONTACT_EMAIL } from '../lib/site';

const githubUrl = process.env.NEXT_PUBLIC_GITHUB_URL || 'https://github.com/25Pradnyesh/Travel-AI-';
const xUrl = process.env.NEXT_PUBLIC_X_URL || 'https://x.com/25Pradnyesh';

const LINKS = [
  { href: '/#how-it-works', label: 'How it works' },
  { href: '/waitlist', label: 'Waitlist' },
  { href: '/qr', label: 'Open on your phone' },
  { href: '/privacy', label: 'Privacy' },
  { href: '/terms', label: 'Terms' },
  { href: '/delete-account', label: 'Delete account' },
];

const itemClass = 'inline-flex min-h-11 items-center decoration-1 underline-offset-4 hover:underline';
const iconClass = 'grid size-11 place-items-center text-ink-dim hover:text-ink';

/** Pass `hasForm` where the waitlist form is already on the page. */
export function Footer({ hasForm = false }: { hasForm?: boolean }) {
  return (
    <footer className="py-12 text-sm">
      <div className="wrap">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-7 sm:flex sm:flex-wrap">
            {LINKS.filter((link) => !(hasForm && link.href === '/waitlist')).map((link) => (
              <Link key={link.href} href={link.href} className={itemClass}>
                {link.label}
              </Link>
            ))}
            <a href={`mailto:${CONTACT_EMAIL}`} className={itemClass}>
              Contact
            </a>
          </nav>
          <div className="-ml-3 flex">
            <a href={githubUrl} target="_blank" rel="noopener noreferrer" aria-label="VAMO on GitHub" className={iconClass}>
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="currentColor"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  clipRule="evenodd"
                  d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
                />
              </svg>
            </a>
            <a href={xUrl} target="_blank" rel="noopener noreferrer" aria-label="VAMO on X" className={iconClass}>
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
            </a>
          </div>
        </div>
        <p className="mt-8 max-w-[75ch] text-sm leading-relaxed text-ink-dim">
          VAMO is an independent project in pre-launch, not affiliated with Instagram or Meta. Map data ©{' '}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="link">
            OpenStreetMap
          </a>
          . Weather by{' '}
          <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" className="link">
            Open-Meteo
          </a>
          . Photos from Unsplash.
        </p>
      </div>
    </footer>
  );
}
