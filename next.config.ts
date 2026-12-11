import type { NextConfig } from "next";

// One canonical host: www.<host> permanently redirects to <host> (path and query
// kept), so every page has a single address instead of being crawled twice.
const siteUrl = new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://someshelf.com')
const wwwRedirects = siteUrl.hostname.startsWith('www.')
  ? []
  : [{
      source: '/:path*',
      has: [{ type: 'host' as const, value: `www.${siteUrl.hostname}` }],
      destination: `${siteUrl.origin}/:path*`,
      permanent: true,
    }]

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // A self-contained server bundle (.next/standalone) for the Docker image: it
  // traces and copies only the node_modules the app needs, so the runtime image
  // doesn't carry the full dependency tree.
  output: 'standalone',
  // Build-time switch for the Horizon UI (menu items, badge, /horizon). Inlined
  // into the client bundle; anything but 1/true — including unset — means off.
  env: { HORIZON_ON: process.env.HORIZON_ON ?? '0' },
  // /sitemap.xml is the sitemap index, served by the /sitemaps/[name] route like
  // every other sitemap file (see lib/sitemap.ts).
  async redirects() {
    return wwwRedirects
  },
  async rewrites() {
    return [{ source: '/sitemap.xml', destination: '/sitemaps/index.xml' }]
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: 'https', hostname: 'covers.openlibrary.org' },
      { protocol: 'https', hostname: 'books.google.com' },
      { protocol: 'http',  hostname: 'books.google.com' },
      { protocol: 'https', hostname: '*.googleapis.com' },
      { protocol: 'https', hostname: '*.nonsapp.com' },
      { protocol: 'http', hostname: '*.nonsapp.com' },
      { protocol: 'https', hostname: '*.someshelf.com' },

      { protocol: 'https', hostname: 'fantlab.ru' },
      { protocol: 'http',  hostname: 'fantlab.ru' },
      { protocol: 'https', hostname: 'image.tmdb.org' },
    ],
  },
};

export default nextConfig;
