import type { MetadataRoute } from 'next'

// Web app manifest: makes the site installable ("Add to Home Screen" / Install
// app) and gives it a standalone, app-like window. Deliberately no service
// worker: Chrome and Edge no longer require one to offer install, and skipping
// it avoids stale cached bundles after each auto-deploy.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'SomeShelf — Books, Movies & Series',
    short_name: 'SomeShelf',
    description:
      'Track the books, films and series you read and watch, rate and review them, and see what friends are up to.',
    start_url: '/?source=pwa',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0d0d0e',
    theme_color: '#0d0d0e',
    categories: ['books', 'entertainment', 'lifestyle'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Discover', url: '/discover', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'My library', url: '/library', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
    ],
  }
}
