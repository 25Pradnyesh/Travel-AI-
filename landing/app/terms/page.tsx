import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage, legalLinkClass } from '../../components/LegalPage';
import { CONTACT_EMAIL } from '../../lib/site';

export const metadata: Metadata = {
  title: 'Terms of use | VAMO',
  description: 'Terms for submitting public Instagram Reels and using VAMO travel results.',
};

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use" draft>
      <p>These terms cover your use of VAMO, a travel app that analyzes public Instagram Reel links to suggest locations and provide information for trip planning.</p>

      <section>
        <h2>Your account</h2>
        <p>You can sign in with Google to sync saved places and analysis history. You are responsible for securing the Google account you use to sign in. You can stop using VAMO at any time and <Link href="/delete-account" className={legalLinkClass}>delete your VAMO account</Link>.</p>
      </section>

      <section>
        <h2>Submitting Reels</h2>
        <p>Submit only public Instagram Reel links you are entitled to share. By submitting a link, you ask VAMO to fetch and process the Reel so it can return travel results. Respect creators’ rights and the terms that apply to the content. Do not use VAMO to bypass access restrictions, track or harass people, or disrupt the service.</p>
      </section>

      <section>
        <h2>Using travel results</h2>
        <p>AI-generated place suggestions, maps, photos, and weather information can be wrong or out of date. Check locations, access rules, opening hours, current conditions, and official travel advisories before relying on a result. Travel decisions are your responsibility.</p>
        <p>Reels, maps, photos, and other third-party material remain subject to their owners’ rights and any applicable licenses.</p>
      </section>

      <section>
        <h2>Service availability</h2>
        <p>Features may change or become unavailable, including when a public Reel is removed or a provider stops supplying data. We may restrict access when use violates these terms or interferes with the service.</p>
      </section>

      <section>
        <h2>Privacy and contact</h2>
        <p>See the <Link href="/privacy" className={legalLinkClass}>Privacy policy</Link> for how VAMO handles data. For questions about these terms, contact <a href={`mailto:${CONTACT_EMAIL}`} className={legalLinkClass}>{CONTACT_EMAIL}</a>.</p>
      </section>
    </LegalPage>
  );
}
