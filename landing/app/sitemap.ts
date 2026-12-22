import type { MetadataRoute } from 'next';
import { SITE_URL } from '../lib/site';

// Every indexable page. /qr and /connect-instagram are noindex.
const PATHS = ['/', '/waitlist/', '/privacy/', '/terms/', '/delete-account/'];

export default function sitemap(): MetadataRoute.Sitemap {
  return PATHS.map((path) => ({ url: new URL(path, SITE_URL).href }));
}
