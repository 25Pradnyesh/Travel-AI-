import type { Metadata, Viewport } from 'next';
import { CONTACT_EMAIL, SITE_URL } from '../lib/site';
import './globals.css';

export const viewport: Viewport = {
  themeColor: '#0b0b0b',
  colorScheme: 'light',
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'VAMO: find where an Instagram Reel was filmed',
  description:
    'Paste an Instagram Reel link and VAMO tells you where it was filmed, when to go and what a day there costs.',
  // './' resolves to each page's own URL.
  alternates: { canonical: './' },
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
    url: './',
    siteName: 'VAMO',
    images: [
      {
        url: '/og.jpg',
        width: 1200,
        height: 630,
        alt: 'VAMO. Drop a reel. Find the place. A waterfall falling into the sea in the Faroe Islands.',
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
    images: ['/og.jpg'],
  },
  robots: {
    index: true,
    follow: true,
  },
};

const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: 'VAMO',
      url: `${SITE_URL}/`,
      logo: `${SITE_URL}/favicon-512.png`,
      email: CONTACT_EMAIL,
      description: 'VAMO is a pre-launch travel app that finds where a public Instagram Reel was filmed.',
      sameAs: ['https://www.instagram.com/heyvamo/', 'https://github.com/25Pradnyesh/Travel-AI-'],
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      name: 'VAMO',
      url: `${SITE_URL}/`,
      publisher: { '@id': `${SITE_URL}/#organization` },
    },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-svh antialiased">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
        {children}
      </body>
    </html>
  );
}
