'use client';

import { useEffect, useRef } from 'react';

const appRoute = 'travelai://connect-instagram';
const tokenPattern = /^[a-f0-9]{64}$/;

export function OpenVamo() {
  const destination = useRef(appRoute);

  useEffect(() => {
    const url = new URL(window.location.href);
    const token = url.searchParams.get('token');
    if (token === null) return;

    url.searchParams.delete('token');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);

    if (tokenPattern.test(token)) {
      destination.current = `${appRoute}?token=${encodeURIComponent(token)}`;
      window.location.assign(destination.current);
    }
  }, []);

  return (
    <button
      type='button'
      onClick={() => window.location.assign(destination.current)}
      className='mt-6 min-h-11 rounded-xl bg-accent-blue px-4 py-2 text-base font-semibold text-obsidian hover:bg-ivory'
    >
      Open VAMO
    </button>
  );
}
