import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Open VAMO on your phone',
  description: 'Scan the QR code to open the VAMO website on your phone.',
  robots: { index: false, follow: true },
};

export default function QrLayout({ children }: { children: React.ReactNode }) {
  return children;
}
