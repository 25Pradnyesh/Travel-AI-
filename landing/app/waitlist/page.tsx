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
      <Header overPhoto />
      <main className="p-3">
        <div data-dark className="relative isolate flex min-h-[calc(100svh-1.5rem)] flex-col justify-center overflow-hidden rounded-[2rem] bg-ink px-5 pt-28 pb-14 text-white">
          <Image
            src="/photos/moorea-island.webp"
            alt="Turquoise lagoon and palm-lined shore on Moorea, French Polynesia"
            fill
            priority
            sizes="100vw"
            className="hero-photo -z-20 object-cover object-[60%_50%]"
          />
          <div className="absolute inset-0 -z-10 bg-linear-to-b from-ink/55 to-transparent to-40%" />
          <div className="rise mx-auto w-full max-w-2xl rounded-[2rem] bg-ink/90 p-6 sm:p-10">
            <h1 className="title text-[clamp(2.2rem,4.48vw,3.6rem)]">
              Be first to try <em>VAMO</em>
            </h1>
            <p className="mt-4 mb-8 max-w-[46ch] text-lg leading-relaxed text-white/90">
              Paste an Instagram Reel link and find out where it was filmed. We’ll let testers in a few at a time.
            </p>
            <WaitlistForm source="waitlist_page" />
          </div>
        </div>
      </main>
      <Footer hasForm />
    </>
  );
}
