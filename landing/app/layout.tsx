import type { Metadata, Viewport } from 'next';
import './globals.css';

export const viewport: Viewport = {
  themeColor: '#0a1826',
  colorScheme: 'light',
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://vamo-xi.vercel.app'),
  title: 'VAMO — Drop a reel. Find the place.',
  description:
    'Paste an Instagram Reel link and VAMO tells you where it was filmed, when to go and what a day there costs.',
  keywords: [
    'travel ai',
    'instagram reel travel',
    'landmark recognition',
    'destination detection',
    'travel dossier',
    'open-meteo travel',
    'vamo',
  ],
  authors: [{ name: 'VAMO Project' }],
  icons: {
    icon: [
      { url: '/favicon.ico' },
      { url: '/favicon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/favicon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
  manifest: '/manifest.webmanifest',
  openGraph: {
    title: 'VAMO — Drop a reel. Find the place.',
    description:
      'Paste an Instagram Reel link and VAMO tells you where it was filmed, when to go and what a day there costs.',
    url: '/',
    siteName: 'VAMO',
    images: [
      {
        url: '/og.png',
        width: 1200,
        height: 630,
        alt: 'VAMO — Drop a reel. Find the place. AI destination detection for travel reels.',
      },
    ],
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'VAMO — Drop a reel. Find the place.',
    description:
      'Paste an Instagram Reel link and VAMO tells you where it was filmed, when to go and what a day there costs.',
    images: ['/og.png'],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-svh antialiased">
        {children}
      </body>
    </html>
  );
}
