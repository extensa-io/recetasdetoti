import type { Metadata, Viewport } from 'next';
import { Playfair_Display, Crimson_Pro } from 'next/font/google';
import { auth } from '@/auth';
import { AuthProvider } from '@/components/auth/AuthProvider';
import { CookingSessionProvider } from '@/components/recipes/CookingSessionProvider';
import { CookingSessionBar } from '@/components/recipes/CookingSessionBar';
import { ServiceWorkerRegistrar } from '@/components/ServiceWorkerRegistrar';
import './globals.css';

export const dynamic = 'force-dynamic';

const playfair = Playfair_Display({
  subsets: ['latin'],
  variable: '--font-playfair',
  display: 'swap',
});

const crimson = Crimson_Pro({
  subsets: ['latin'],
  weight: ['300', '400'],
  style: ['normal', 'italic'],
  variable: '--font-crimson',
  display: 'swap',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: '#E34234',
};

export const metadata: Metadata = {
  title: 'Las Recetas de Toti',
  description: 'Advanced Recipe Management with AI - Full-text search, vector search, and intelligent cooking assistance',
  keywords: ['recipes', 'cooking', 'AI', 'search', 'Spanish', 'food'],
  authors: [{ name: 'Las Recetas de Toti' }],
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '32x32', type: 'image/x-icon' },
      { url: '/favicon.svg', type: 'image/svg+xml' },
    ],
    apple: '/apple-touch-icon.png',
  },
  openGraph: {
    title: 'Las Recetas de Toti',
    description: 'Advanced Recipe Management with AI',
    type: 'website',
    locale: 'es_ES',
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await auth();

  return (
    <html lang="es" className={`${playfair.variable} ${crimson.variable}`}>
      <body>
        <AuthProvider session={session}>
          <CookingSessionProvider>
            {children}
            <CookingSessionBar />
          </CookingSessionProvider>
          <ServiceWorkerRegistrar />
        </AuthProvider>
      </body>
    </html>
  );
}
