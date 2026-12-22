import type { ReactNode } from 'react';
import { Footer } from './Footer';
import { Header } from './Header';

export const legalContactEmail = 'support@example.com';
export const legalLinkClass = 'link text-ink';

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
    <div className="flex min-h-svh flex-col">
      <Header />
      <main className="wrap flex-1 pt-32 pb-24 lg:pt-44">
        <article className="max-w-[68ch]">
          <h1 className="title text-[clamp(3rem,7vw,5rem)]">{title}</h1>
          {draft && <p className="mt-5 font-medium text-lake">Draft, pending legal review</p>}
          <div className="mt-10 space-y-10 text-[17px] leading-relaxed text-ink-dim [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:text-ink [&_li]:marker:text-lake [&_section]:space-y-3">
            {children}
          </div>
        </article>
      </main>
      <Footer />
    </div>
  );
}
