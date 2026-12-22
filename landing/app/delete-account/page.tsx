import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage, legalLinkClass } from '../../components/LegalPage';
import { CONTACT_EMAIL } from '../../lib/site';

export const metadata: Metadata = {
  title: 'Delete your VAMO account',
  description: 'How to delete your VAMO account and synced data in the app or request deletion by email.',
};

export default function DeleteAccountPage() {
  return (
    <LegalPage title="Delete your VAMO account">
      <section>
        <h2>Delete your account in the app</h2>
        <ol className="list-decimal space-y-2 pl-6">
          <li>Open VAMO and sign in to the account you want to delete.</li>
          <li>Go to <strong>Profile</strong> and select <strong>Delete account</strong>.</li>
          <li>Confirm by selecting <strong>Delete account</strong> again. Deletion is permanent.</li>
        </ol>
      </section>

      <section>
        <h2>Request deletion without the app</h2>
        <p>
          <a href={`mailto:${CONTACT_EMAIL}?subject=VAMO%20account%20deletion`} className={legalLinkClass}>Email a VAMO account deletion request</a>{' '}
          ({CONTACT_EMAIL}). Send the request from the email address you use to sign in to VAMO so we can verify ownership. Keep passwords and verification codes private.
        </p>
      </section>

      <section>
        <h2>What gets deleted</h2>
        <p>VAMO deletes your account and profile, synced saved places, and analysis history, including the associated Reel URLs and results stored in your account.</p>
        <p>Your Google account and the original Instagram posts are managed by those services. For details on how VAMO handles data, see the <Link href="/privacy" className={legalLinkClass}>Privacy policy</Link>.</p>
      </section>
    </LegalPage>
  );
}
