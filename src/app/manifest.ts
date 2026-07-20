import type { MetadataRoute } from 'next';

// Served at /manifest.webmanifest. Next.js injects the <link rel="manifest"> tag.
// Relative start_url/scope keep this correct on any origin (localhost or the deployed domain).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Las Recetas de Toti',
    short_name: 'Recetas',
    description:
      'Advanced recipe management with AI — full-text search, vector search, and intelligent cooking assistance.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#FFF8DC',
    theme_color: '#E34234',
    lang: 'es',
    categories: ['food', 'lifestyle'],
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
