import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage, legalLinkClass } from '../../components/LegalPage';
import { CONTACT_EMAIL } from '../../lib/site';

export const metadata: Metadata = {
  title: 'Privacy policy | VAMO',
  description: 'How VAMO uses Reel submissions, account information, and saved travel data.',
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" draft>
      <p>VAMO uses the information below to find places in public Instagram Reels and let you revisit and save the results.</p>

      <section>
        <h2>What we collect</h2>
        <ul className="list-disc space-y-2 pl-6">
          <li>When you sign in with Google, we receive basic account information such as your email address, name, and profile picture. Supabase manages your VAMO account and sign-in session.</li>
          <li>When you submit a public Instagram Reel URL, we fetch and analyze available Reel content. This can include the caption, video frames, spoken audio, and text that appears on screen.</li>
          <li>When you are signed in, Supabase stores your saved places and analysis history, including submitted Reel URLs and associated results, so you can access them across devices.</li>
          <li>If you join the website waitlist, we store your email address and consent to send early access updates. If you contact us, we receive your email address and the details you share.</li>
        </ul>
      </section>

      <section>
        <h2>Services we use</h2>
        <ul className="list-disc space-y-2 pl-6">
          <li><strong>Google Sign-In and Supabase</strong> authenticate you. Supabase also hosts account and travel data.</li>
          <li><strong>Google Gemini</strong> can process selected Reel frames, extracted text, and candidate place details to help identify locations.</li>
          <li><strong>OpenStreetMap services and Google Places</strong> can receive place names or coordinates to look up locations and nearby points of interest.</li>
          <li><strong>Wikimedia Commons</strong> receives place searches for relevant photos. <strong>Open-Meteo</strong> uses location queries for weather and climate information.</li>
        </ul>
      </section>

      <section>
        <h2>Your choices and data retention</h2>
        <p>Synced saved places and analyses are available in your account until you remove them or delete the account. You can remove individual saved places or analyses in the app.</p>
        <p>See <Link href="/delete-account" className={legalLinkClass}>Delete your VAMO account</Link> for deletion instructions and the types of data deleted. For privacy questions or requests about your information, contact <a href={`mailto:${CONTACT_EMAIL}`} className={legalLinkClass}>{CONTACT_EMAIL}</a>.</p>
      </section>
    </LegalPage>
  );
}
