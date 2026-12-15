import type { Metadata } from 'next';
import { OpenVamo } from './open-vamo';

export const metadata: Metadata = {
  title: 'Connect Instagram to VAMO',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function ConnectInstagramPage() {
  return (
    <main className='grid min-h-svh place-items-center px-4 py-12'>
      <section className='glass-panel w-full max-w-md rounded-3xl p-6 text-center sm:p-8'>
        <h1 className='text-3xl font-semibold text-balance'>Open VAMO to finish connecting</h1>
        <p className='mt-4 text-base text-ivory-dim text-pretty'>
          Continue in the app to connect Instagram and save places from your DMs.
        </p>
        <OpenVamo />
        <p className='mt-4 text-sm text-ivory-dim'>App Store link coming soon.</p>
      </section>
    </main>
  );
}
