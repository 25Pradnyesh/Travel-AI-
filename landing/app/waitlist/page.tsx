import type { Metadata } from 'next';
import Image from 'next/image';
import { Footer } from '../../components/Footer';
import { Header } from '../../components/Header';
import { WaitlistForm } from '../../components/WaitlistForm';

const title = 'Join the VAMO waitlist';
const description = 'Get early access to VAMO, the app that tells you where an Instagram Reel was filmed.';

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, url: '/waitlist', type: 'website', images: ['/og.jpg'] },
};

export default function WaitlistPage() {
  return (
    <>
      <Header />
      <main className="grid lg:min-h-svh lg:grid-cols-2">
        <div className="relative h-[34svh] lg:h-auto">
          <Image
            src="/photos/moorea-island.webp"
            alt="Turquoise lagoon and palm-lined shore on Moorea, French Polynesia"
            fill
            priority
            sizes="(min-width: 64rem) 50vw, 100vw"
            className="object-cover object-[80%_60%]"
          />
          <div className="absolute inset-x-0 top-0 h-28 bg-linear-to-b from-onyx/80 to-transparent" />
        </div>
        <div className="flex flex-col justify-center px-5 py-12 sm:px-10 lg:px-16 lg:pt-32 lg:pb-16">
          <div className="max-w-xl">
            <h1 className="display text-[clamp(3rem,6vw,5rem)]">Be first to try VAMO</h1>
            <p className="mt-5 mb-9 max-w-[44ch] text-lg leading-relaxed text-ivory-dim">
              Paste an Instagram Reel link and find out where it was filmed. We’ll let testers in a few at a time.
            </p>
            <WaitlistForm source="waitlist_page" />
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
