import type { Metadata, Viewport } from 'next';
import { Geist_Mono, Inter } from 'next/font/google';
import { Providers } from '~/components/layout/providers';
import { SiteHeader } from '~/components/layout/site-header';
import { site } from '~/constants/site';
import { env } from '~/server/config/env';
import './globals.css';

const inter = Inter({ variable: '--font-inter', subsets: ['latin'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });

export const metadata: Metadata = {
  metadataBase: new URL(env.APP_URL),
  title: { default: site.name, template: `%s · ${site.name}` },
  description: site.description,
  openGraph: { type: 'website', siteName: site.name, title: site.name, description: site.description },
  twitter: { card: 'summary_large_image', title: site.name, description: site.description },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0a0a' },
  ],
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${inter.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <body>
        <Providers>
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:ring-3 focus:ring-ring/50"
          >
            Skip to content
          </a>
          <SiteHeader />
          {children}
          <footer className="border-t">
            <div className="mx-auto w-full max-w-5xl px-4 py-6 text-sm text-muted-foreground">
              {site.name} · Built with Next.js
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
