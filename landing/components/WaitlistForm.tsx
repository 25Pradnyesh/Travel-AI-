'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';

type Status = 'idle' | 'submitting' | 'success' | 'duplicate' | 'error';

export function WaitlistForm({ source }: { source: string }) {
  const id = useId();
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');

  const fail = (message: string) => {
    setStatus('error');
    setError(message);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail) return fail('Enter your email address.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      return fail('That email doesn’t look right. Check it and try again.');
    }
    if (!consent) return fail('Tick the box so we can email you about early access.');

    setStatus('submitting');
    try {
      const res = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email: cleanEmail, consent, source, website: honeypot }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) return fail(data?.error || 'We couldn’t add you. Please try again.');
      setStatus(data?.duplicate ? 'duplicate' : 'success');
      setEmail('');
    } catch {
      fail('We couldn’t reach the waitlist. Check your connection and try again.');
    }
  };

  if (status === 'success' || status === 'duplicate') {
    return (
      <div role="status">
        <p className="title flex items-center gap-3 text-3xl">
          <Check className="size-8 shrink-0 text-sky" aria-hidden="true" />
          {status === 'duplicate' ? 'You’re already on the list' : 'You’re on the list'}
        </p>
        <p className="mt-3 leading-relaxed text-white/90">We’ll email you when there’s a spot to try VAMO.</p>
        <button
          type="button"
          onClick={() => setStatus('idle')}
          className="link mt-4 min-h-11 cursor-pointer text-[15px]"
        >
          Add another email
        </button>
      </div>
    );
  }

  const submitting = status === 'submitting';
  const clearError = () => {
    if (status === 'error') setStatus('idle');
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      {/* Honeypot: hidden from people, filled in by bots */}
      <input
        type="text"
        name="website"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        className="hidden"
        aria-hidden="true"
      />

      <label htmlFor={`${id}-email`} className="block font-semibold">
        Email address
      </label>
      <div className="mt-2 flex flex-col gap-3 sm:flex-row">
        <input
          id={`${id}-email`}
          type="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            clearError();
          }}
          placeholder="you@email.com"
          autoComplete="email"
          disabled={submitting}
          aria-describedby={status === 'error' ? `${id}-error` : undefined}
          className="min-h-13 min-w-0 rounded-full border border-white/60 bg-ink/60 px-5 text-base placeholder:text-white/75 sm:flex-1"
        />
        <button type="submit" disabled={submitting} className="btn btn-white shrink-0">
          {submitting ? 'Joining…' : 'Join the waitlist'}
        </button>
      </div>

      <label className="mt-4 flex min-h-11 cursor-pointer items-start gap-3 py-1 text-[15px] leading-snug text-white/90">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => {
            setConsent(e.target.checked);
            clearError();
          }}
          disabled={submitting}
          className="mt-px size-5 shrink-0 cursor-pointer"
        />
        I agree to receive early access updates and release notifications from VAMO.
      </label>

      {status === 'error' && (
        <p id={`${id}-error`} role="alert" className="mt-2 text-[15px] font-medium text-alert">
          {error}
        </p>
      )}

      <p className="mt-3 text-sm text-white/90">
        How we use your email:{' '}
        <Link href="/privacy" className="link">
          privacy policy
        </Link>
      </p>
    </form>
  );
}
