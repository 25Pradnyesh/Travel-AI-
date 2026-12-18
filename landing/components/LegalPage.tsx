import type { ReactNode } from 'react';
import { Footer } from './Footer';
import { Header } from './Header';

export const legalContactEmail = 'support@example.com';
export const legalLinkClass = 'text-[#a6dcf8] underline underline-offset-4 hover:text-[#fbf4e3] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#a6dcf8]';

export function LegalPage({
  title,
  draft = false,
  children,
}: {
  title: string;
  draft?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <Header variant="solid" />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6 sm:py-16">
        <article className="rounded-3xl border border-[#fbf4e3]/15 bg-[#0a1118] p-6 sm:p-10">
          {draft && (
            <p className="mb-4 text-sm font-semibold text-[#a6dcf8]">
              Draft — pending legal review
            </p>
          )}
          <h1 className="mb-6 text-balance font-serif text-4xl italic sm:text-5xl">{title}</h1>
          <div className="space-y-8 text-pretty leading-relaxed text-[#cfc8b8] [&_h2]:text-balance [&_h2]:font-serif [&_h2]:text-2xl [&_h2]:text-[#fbf4e3] [&_section]:space-y-2">
            {children}
          </div>
        </article>
      </main>
      <Footer />
    </div>
  );
}
