import Image from 'next/image';
import Link from 'next/link';
import { MapPin } from 'lucide-react';
import { DailyCost } from '../components/DailyCost';
import { DemoPlayer } from '../components/DemoPlayer';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { PlaceFan } from '../components/PlaceFan';
import { WaitlistForm } from '../components/WaitlistForm';

const CLUES = [
  { title: 'Scenery', detail: 'Coastlines, peaks, streets and terrain.' },
  { title: 'Landmarks', detail: 'Buildings and natural sights it recognises.' },
  { title: 'Words on screen', detail: 'Signs in the shot and text added on top.' },
  { title: 'The caption', detail: 'Place names and hints the creator left.' },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const WORKS_NOW = [
  'Find the place in a public Instagram Reel',
  'See the best season to go',
  'Open the spot on a map, with what’s nearby',
  'Get a daily cost at three spending levels',
  'Try sample places without a reel, even offline',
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

export default function LandingPage() {
  return (
    <>
      <Header overPhoto />
      <main>
        <section className="p-3" aria-labelledby="hero-title">
          <div data-dark className="relative isolate flex h-[calc(100svh-1.5rem)] min-h-[38rem] flex-col items-center justify-between overflow-hidden rounded-[2rem] bg-ink px-5 pt-26 pb-8 text-center text-white lg:min-h-[42rem] lg:pt-30 lg:pb-12">
            <Image
              src="/photos/ladakh-himalayas.webp"
              alt="Mountains in Ladakh mirrored in still water under a deep blue sky"
              fill
              priority
              sizes="100vw"
              className="hero-photo -z-20 object-cover object-[60%_50%]"
            />
            <div className="hero-shade absolute inset-0 -z-10" />

            <h1 id="hero-title" className="rise title text-[clamp(2rem,10vw,2.6rem)] sm:text-[clamp(2.6rem,5.92vw,5.4rem)]">
              <span className="block">Drop a reel.</span>
              <em className="block">Find the place.</em>
            </h1>

            <div className="rise flex w-full flex-col items-center [animation-delay:120ms]">
              <p className="max-w-[40ch] text-lg leading-relaxed text-pretty lg:text-xl">
                Paste an Instagram Reel link. VAMO tells you where it was filmed and helps you plan the trip.
              </p>
              <div className="mt-6 flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row">
                <Link href="/waitlist" className="btn btn-white sm:min-w-52">
                  Join the waitlist
                </Link>
                <a href="#how-it-works" className="btn btn-glass">
                  See how it works
                </a>
              </div>
              <p className="mt-6 flex items-center gap-1.5 text-sm font-medium lg:absolute lg:bottom-14 lg:left-10 lg:mt-0">
                <MapPin className="size-4" aria-hidden="true" /> Ladakh, India
              </p>
            </div>
          </div>
        </section>

        <section className="overflow-x-clip py-20 lg:py-28" aria-labelledby="places-title">
          <div className="wrap text-center">
            <h2 id="places-title" className="title mx-auto max-w-[16ch] text-[clamp(2rem,4.32vw,3.8rem)]">
              You saved the view. Now get the name
            </h2>
            <p className="mx-auto mt-5 mb-12 max-w-[44ch] text-lg leading-relaxed text-pretty text-ink-dim">
              Most travel reels never say where they are. VAMO gives you the place.
            </p>
            <PlaceFan />
          </div>
        </section>

        <section id="how-it-works" className="px-3" aria-labelledby="how-it-works-title">
          <div data-dark className="rounded-[2rem] bg-ink py-16 text-white lg:py-24">
            <div className="wrap">
              <DemoPlayer />
            </div>
          </div>
        </section>

        <section className="py-20 lg:py-32" aria-labelledby="clues-title">
          <div className="wrap grid items-center gap-12 lg:grid-cols-2 lg:gap-20">
            <div>
              <h2 id="clues-title" className="title text-[clamp(2rem,3.84vw,3.4rem)]">
                Four kinds of clue, one place
              </h2>
              <dl className="mt-10 max-w-lg space-y-7">
                {CLUES.map(({ title, detail }) => (
                  <div key={title}>
                    <dt className="text-2xl font-medium tracking-tight">{title}</dt>
                    <dd className="mt-1 text-lg leading-relaxed text-ink-dim">{detail}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <figure>
              <div className="relative aspect-[4/5] overflow-hidden rounded-[2rem] text-white lg:aspect-[5/6]">
                <Image
                  src="/photos/swiss-alps.webp"
                  alt="Snowy Swiss peaks above green pasture, wooden houses and a small chapel by a lake"
                  fill
                  sizes="(min-width: 64rem) 50vw, 100vw"
                  className="object-cover object-[62%_50%]"
                />
                <div className="absolute inset-x-0 bottom-0 h-1/3 bg-linear-to-t from-ink/85 to-transparent" />
                <div aria-hidden="true">
                  <span className="clue top-[17%] left-[42%]">Scenery</span>
                  <span className="clue top-[62%] left-[46%]">Landmark</span>
                  <div className="absolute top-[36%] left-[7%] flex flex-col items-start gap-2">
                    <span className="rounded-lg bg-white px-3 py-1.5 text-xl font-semibold text-ink">worth the early train</span>
                    <span className="clue-tag">Words on screen</span>
                  </div>
                  <div className="absolute inset-x-[7%] bottom-[6%] flex items-center justify-between gap-3">
                    <span className="text-lg font-medium">Day two in the Swiss Alps</span>
                    <span className="clue-tag">Caption</span>
                  </div>
                </div>
              </div>
              <figcaption className="mt-3 text-sm text-ink-dim">Illustration of a reel, not a real result.</figcaption>
            </figure>
          </div>
        </section>

        <section id="trip-plan" aria-labelledby="trip-plan-title">
          <div className="wrap">
            <h2 id="trip-plan-title" className="title max-w-[18ch] text-[clamp(2rem,4.32vw,3.8rem)]">
              One reel in, a trip plan out
            </h2>
            <p className="mt-5 max-w-[46ch] text-lg leading-relaxed text-pretty text-ink-dim">
              This is what VAMO returned for the Jeju Island reel in the demo above.
            </p>

            <div className="mt-12 grid gap-4 lg:grid-cols-12">
              <div className="relative isolate flex min-h-[24rem] flex-col justify-end overflow-hidden rounded-[2rem] p-7 text-white lg:col-span-7 lg:p-9">
                <Image
                  src="/photos/jeju-island.webp"
                  alt="Sunrise behind the Seongsan Ilchulbong crater on Jeju Island"
                  fill
                  sizes="(min-width: 64rem) 58vw, 100vw"
                  className="-z-20 object-cover object-[70%_50%]"
                />
                <div className="absolute inset-0 -z-10 bg-linear-to-t from-ink/85 via-ink/25 via-45% to-transparent to-70%" />
                <p>Where it was filmed</p>
                <h3 className="title mt-1 text-5xl lg:text-6xl">
                  Jeju Island, South Korea
                </h3>
              </div>

              <div className="rounded-[2rem] bg-mist p-6 lg:col-span-5 lg:p-8">
                <h3 className="mb-5 text-lg font-semibold">What a day costs</h3>
                <DailyCost />
              </div>

              <div className="rounded-[2rem] bg-mist p-7 lg:col-span-7 lg:p-9">
                <h3 className="text-lg font-semibold">Best time to go</h3>
                <p className="title mt-2 text-4xl lg:text-5xl">September to November</p>
                <ol className="mt-8 grid grid-cols-12 gap-1 sm:gap-2" aria-hidden="true">
                  {MONTHS.map((month, i) => {
                    const best = i >= 8 && i <= 10;
                    return (
                      <li key={month} className={`text-center text-sm ${best ? 'font-semibold' : 'text-ink-dim'}`}>
                        <span className={`mb-2 block h-12 rounded-lg ${best ? 'bg-ink' : 'bg-white'}`} />
                        <span className="sm:hidden">{month[0]}</span>
                        <span className="hidden sm:inline">{month}</span>
                      </li>
                    );
                  })}
                </ol>
              </div>

              <div className="flex flex-col justify-between gap-10 rounded-[2rem] bg-ink p-7 text-white lg:col-span-5 lg:p-9">
                <h3 className="text-lg font-semibold">How long to stay</h3>
                <p className="title text-5xl sm:text-6xl lg:text-7xl">
                  3 to 5 days
                </p>
              </div>
            </div>
          </div>
        </section>

        <section id="status" className="py-20 lg:py-32" aria-labelledby="status-title">
          <div className="wrap">
            <h2 id="status-title" className="title max-w-[18ch] text-[clamp(2rem,4.32vw,3.8rem)]">
              What works today, and what’s next
            </h2>
            <div className="mt-12 grid gap-12 lg:grid-cols-2 lg:gap-20">
              <div>
                <h3 className="text-lg font-semibold">Works today</h3>
                <ul className="mt-4 divide-y divide-ink/15 border-t border-ink/15 text-xl leading-snug font-medium">
                  {WORKS_NOW.map((item) => (
                    <li key={item} className="py-4.5">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="text-ink-dim">
                <h3 className="text-lg font-semibold">Coming next</h3>
                <ul className="mt-4 divide-y divide-ink/15 border-t border-ink/15 text-xl leading-snug">
                  {COMING_NEXT.map((item) => (
                    <li key={item} className="py-4.5">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        <section id="questions" className="px-3" aria-labelledby="questions-title">
          <div className="rounded-[2rem] bg-mist py-16 lg:py-24">
            <div className="wrap grid gap-8 lg:grid-cols-[1fr_1.5fr] lg:gap-20">
              <h2 id="questions-title" className="title text-[clamp(2rem,3.84vw,3.4rem)]">
                Good to know
              </h2>
              <div className="divide-y divide-ink/15">
                {QUESTIONS.map(({ q, a }) => (
                  <details key={q} className="faq group">
                    <summary className="flex min-h-16 cursor-pointer items-center justify-between gap-6 py-4 text-xl font-medium">
                      {q}
                      <span className="faq-mark" aria-hidden="true" />
                    </summary>
                    <p className="max-w-[58ch] pb-6 text-lg leading-relaxed text-ink-dim">{a}</p>
                  </details>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="waitlist" className="p-3" aria-labelledby="waitlist-title">
          <div data-dark className="relative isolate overflow-hidden rounded-[2rem] bg-ink px-5 py-20 text-white lg:py-32">
            <Image src="/photos/arctic-aurora.webp" alt="" fill sizes="100vw" className="-z-20 object-cover" />
            <div className="absolute inset-0 -z-10 bg-ink/45" />
            <h2 id="waitlist-title" className="title text-center text-[clamp(2.4rem,5.28vw,4.6rem)]">
              Try VAMO <em>early</em>
            </h2>
            <p className="mx-auto mt-4 mb-10 text-center text-lg leading-relaxed text-balance">
              Leave your email and we’ll invite you when there’s a spot.
            </p>
            <div className="mx-auto max-w-xl">
              <WaitlistForm source="website" />
            </div>
          </div>
        </section>
      </main>
      <Footer hasForm />
    </>
  );
}
