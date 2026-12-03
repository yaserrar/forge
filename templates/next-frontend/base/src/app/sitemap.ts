import type { MetadataRoute } from 'next';
import { APP_URL } from '~/lib/app-url';

/** Public pages only (the API is disallowed in robots.ts). */
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: APP_URL, changeFrequency: 'monthly' }];
}
