import Image from 'next/image';
import { DemoPlayer } from '../components/DemoPlayer';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { HeroReveal } from '../components/HeroReveal';
import { WaitlistForm } from '../components/WaitlistForm';

// Values the app shows for the Jeju Island reel in the demo video.
const BUDGETS = [
  { tier: 'Budget', krw: '48,000' },
  { tier: 'Mid-range', krw: '125,000' },
  { tier: 'Comfortable', krw: '268,000' },
];

const WORKS_NOW = [
  {
    title: 'Finds places in public Instagram Reels',
    detail: 'From scenery, landmarks, on-screen text and the caption.',
  },
  {
    title: 'Tells you the best season to go',
    detail: 'Based on the last five full years of Open-Meteo weather records.',
  },
  { title: 'Shows the spot and what’s nearby', detail: 'Maps and places come from OpenStreetMap.' },
  { title: 'Estimates what a day will cost', detail: 'Three levels, worked out from national price data.' },
  { title: 'Lets you try it without a reel', detail: 'Sample places are built in and open offline.' },
];

const COMING_NEXT = [
  'Share to VAMO straight from Instagram',
  'TikTok and YouTube Shorts links',
  'Several reels in one itinerary',
  'Live hotel and flight prices',
  'Booking and transit links',
];

const QUESTIONS = [
  {
    q: 'What does VAMO do?',
    a: 'VAMO is a travel app that finds where an Instagram Reel was filmed. Paste the link and it shows the place on a map and the best season to go. Where it has the data, it also suggests how long to stay and estimates what a day there costs.',
  },
  {
    q: 'How does it work out the place?',
    a: 'It looks for clues in the caption, scenery, landmarks, on-screen text and speech, then matches them to a real place on the map. A clear caption can be enough. A reel with few clues can come back wrong or with no match.',
  },
  {
    q: 'Which links work?',
    a: 'Links to public Instagram Reels, with /reel/, /reels/ or /p/ in the address. Private accounts, Stories, TikTok and YouTube Shorts don’t work today.',
  },
  {
    q: 'What does VAMO cost?',
    a: 'Joining the waitlist is free. We haven’t announced a launch price. The daily budgets in VAMO estimate what your trip would cost, and they aren’t a charge from us.',
  },
  {
    q: 'Can I use it now?',
    a: 'Not yet. VAMO is in pre-launch. Join the waitlist and we’ll email you when there’s a spot to test it.',
  },
  {
    q: 'Is this the same as other apps called Vamo?',
    a: 'No. Other products use the name. This VAMO is an independent project for finding the places in Instagram Reels, and it isn’t affiliated with them, Instagram or Meta.',
  },
];

const h2Class = 'display text-[clamp(2.5rem,5.5vw,4.5rem)]';

export default function LandingPage() {
  return (
    <>
      <Header />
      <main>
        <HeroReveal />

        <section id="how-it-works" className="py-24 lg:py-32" aria-labelledby="how-it-works-title">
          <div className="wrap">
            <DemoPlayer />
          </div>
        </section>

        <section id="trip-plan" className="bg-ivory py-24 text-onyx lg:py-32" aria-labelledby="trip-plan-title">
          <div className="wrap">
            <h2 id="trip-plan-title" className={`${h2Class} max-w-3xl`}>
              You get the place, and a plan for going
            </h2>
            <p className="mt-5 max-w-[48ch] text-lg leading-relaxed text-pretty text-ink-dim">
              This is what VAMO returned for the Jeju Island reel in the demo above.
            </p>

            <div className="mt-12 grid gap-10 lg:mt-16 lg:grid-cols-2 lg:gap-16">
              <div className="relative isolate grid place-items-center overflow-hidden rounded-3xl px-6 py-10">
                <Image
                  src="/photos/jeju-island.webp"
                  alt=""
                  fill
                  sizes="(min-width: 64rem) 50vw, 100vw"
                  className="-z-10 object-cover object-[68%_50%]"
                />
                {/* Shorter than the capture, so the phone's status bar is cropped off the top */}
                <div className="relative aspect-[380/780] w-60 overflow-hidden rounded-[2rem] border-[5px] border-[#1d2832] bg-onyx shadow-[0_2rem_4rem_-1rem_rgb(0_0_0/0.7)]">
                  <Image
                    src="/images/app-screens/3-destination.webp"
                    alt="VAMO result screen for Jeju Island, marked verified, with best season, daily budget and ideal stay"
                    fill
                    sizes="240px"
                    className="object-cover object-bottom"
                  />
                </div>
              </div>

              <dl className="divide-y divide-onyx/20 border-y border-onyx/20">
                <div className="py-6">
                  <dt className="text-[15px] text-ink-dim">Where it was filmed</dt>
                  <dd className="display mt-1 text-4xl lg:text-5xl">Jeju Island, South Korea</dd>
                </div>
                <div className="py-6">
                  <dt className="text-[15px] text-ink-dim">Best time to go</dt>
                  <dd className="mt-1 text-xl font-semibold">Autumn, September to November</dd>
                </div>
                <div className="py-6">
                  <dt className="text-[15px] text-ink-dim">How long to stay</dt>
                  <dd className="mt-1 text-xl font-semibold">3 to 5 days</dd>
                </div>
                <div className="py-6">
                  <dt className="text-[15px] text-ink-dim">What a day costs</dt>
                  <dd className="mt-3">
                    <ul className="space-y-2 text-lg">
                      {BUDGETS.map((b) => (
                        <li key={b.tier} className="flex justify-between gap-4">
                          <span>{b.tier}</span>
                          <span className="font-semibold tabular-nums">KRW {b.krw}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-4 text-[15px] leading-relaxed text-ink-dim">
                      Estimates per person, room included. Flights, visas and insurance are extra.
                    </p>
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </section>

        <section id="status" className="py-24 lg:py-32" aria-labelledby="status-title">
          <div className="wrap">
            <h2 id="status-title" className={`${h2Class} max-w-3xl`}>
              What works today, and what’s next
            </h2>
            <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-ivory-dim">
              VAMO is an early prototype and can get a place wrong, so check the result before you book.
            </p>

            <div className="mt-14 grid gap-16 lg:grid-cols-[1.5fr_1fr] lg:gap-24">
              <div>
                <h3 className="text-xl font-semibold text-gold">Works today</h3>
                <ul className="mt-4 divide-y divide-ivory/20 border-y border-ivory/20">
                  {WORKS_NOW.map((item) => (
                    <li key={item.title} className="py-5">
                      <p className="text-xl font-medium">{item.title}</p>
                      <p className="mt-1 leading-relaxed text-ivory-dim">{item.detail}</p>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-xl font-semibold">Coming next</h3>
                <ul className="mt-4 divide-y divide-ivory/20 border-y border-ivory/20">
                  {COMING_NEXT.map((item) => (
                    <li key={item} className="py-4 text-lg text-ivory-dim">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        <section id="questions" className="bg-ivory py-24 text-onyx lg:py-32" aria-labelledby="questions-title">
          <div className="wrap grid gap-10 lg:grid-cols-[1fr_1.5fr] lg:gap-24">
            <h2 id="questions-title" className={h2Class}>
              Questions about VAMO
            </h2>
            <div className="divide-y divide-onyx/20 border-y border-onyx/20">
              {QUESTIONS.map((item) => (
                <div key={item.q} className="py-6">
                  <h3 className="text-xl font-semibold">{item.q}</h3>
                  <p className="mt-2 max-w-[62ch] text-[17px] leading-relaxed text-pretty text-ink-dim">{item.a}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section
          id="waitlist"
          className="relative isolate overflow-hidden py-28 lg:py-44"
          aria-labelledby="waitlist-title"
        >
          <Image src="/photos/arctic-aurora.webp" alt="" fill sizes="100vw" className="-z-10 object-cover" />
          <div className="absolute inset-0 -z-10 bg-onyx/60" />
          <div className="wrap grid gap-10 lg:grid-cols-2 lg:items-center lg:gap-24">
            <div>
              <h2 id="waitlist-title" className="display text-[clamp(3rem,7vw,5.5rem)]">
                Try VAMO early
              </h2>
              <p className="mt-5 max-w-[42ch] text-lg leading-relaxed">
                We’ll let testers in a few at a time. Leave your email and we’ll invite you when there’s a spot.
              </p>
            </div>
            <div className="rounded-3xl bg-onyx p-6 sm:p-8">
              <WaitlistForm source="website" />
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
