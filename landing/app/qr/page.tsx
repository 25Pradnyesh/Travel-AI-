'use client';

import React, { useEffect, useState } from 'react';
import { Footer } from '../../components/Footer';
import { Header } from '../../components/Header';
import { generateQrMatrix, matrixToSvg } from '../../lib/qr';

const PRODUCTION_URL = 'https://vamo-xi.vercel.app';

export default function QrPage() {
  const [url, setUrl] = useState(PRODUCTION_URL);
  const [copied, setCopied] = useState(false);
  const [svgContent, setSvgContent] = useState('');

  useEffect(() => {
    // Read from env or current window location (fallback to verified production HTTPS URL on localhost)
    const isLocalhost =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1' ||
        window.location.hostname.endsWith('.local'));

    const target =
      process.env.NEXT_PUBLIC_APP_URL ||
      (typeof window !== 'undefined' && !isLocalhost
        ? window.location.origin
        : PRODUCTION_URL);

    setUrl(target);
    try {
      const matrix = generateQrMatrix(target);
      // High-contrast dark navy modules (#081218) on pure white background (#ffffff) with 4-module quiet zone
      const svg = matrixToSvg(matrix, 10, 4, '#081218', '#ffffff');
      setSvgContent(svg);
    } catch {
      // Quiet fallback
    }
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const handleDownloadSvg = () => {
    if (!svgContent) return;
    const blob = new Blob([svgContent], { type: 'image/svg+xml' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = 'vamo-qr.svg';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(blobUrl);
  };

  return (
    <>
      <Header />
      <main className="wrap grid min-h-svh items-center gap-10 pt-28 pb-16 lg:grid-cols-2 lg:gap-24">
        <div>
          <h1 className="title text-[clamp(2.4rem,5.6vw,4.4rem)]">Open VAMO <em>on your phone</em></h1>
          <p className="mt-5 max-w-[40ch] text-lg leading-relaxed text-ink-dim">
            Point your phone’s camera at the code, or copy the link and send it to yourself.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <button type="button" onClick={handleCopy} className="btn btn-ink">
              <span aria-live="polite">{copied ? 'Link copied' : 'Copy the link'}</span>
            </button>
            <button type="button" onClick={handleDownloadSvg} className="btn border border-ink hover:bg-mist">
              Download the code
            </button>
          </div>
          <p className="mt-5 text-sm break-all text-ink-dim">{url}</p>
        </div>

        {/* White ground and quiet zone keep the code readable by every camera */}
        <div className="mx-auto aspect-square w-full max-w-sm rounded-[2rem] bg-white p-5 ring-12 ring-mist lg:max-w-md">
          {svgContent && (
            <div
              role="img"
              aria-label={`QR code for ${url}`}
              className="[&>svg]:size-full"
              dangerouslySetInnerHTML={{ __html: svgContent }}
            />
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
