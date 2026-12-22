import type { Metadata, Viewport } from "next";
import "./globals.css";
import { getLocale } from "@/lib/seo";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://someshelf.com").replace(/\/+$/, "");

// Sitewide brand entity + sitelinks searchbox structured data so Google's
// Knowledge Graph recognizes "SomeShelf" as a distinct brand and website.
const SITE_JSON_LD = JSON.stringify({
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: "SomeShelf",
      alternateName: ["Someshelf", "Some Shelf"],
      url: SITE_URL,
      logo: {
        "@type": "ImageObject",
        url: `${SITE_URL}/icons/icon-512.png`,
      },
      description:
        "SomeShelf is an ad-free social library to track books, films, and TV series, rate and review them, and see what friends are reading and watching.",
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: SITE_URL,
      name: "SomeShelf",
      alternateName: ["Someshelf", "Some Shelf"],
      publisher: { "@id": `${SITE_URL}/#organization` },
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate: `${SITE_URL}/search?q={search_term_string}`,
        },
        "query-input": "required name=search_term_string",
      },
    },
  ],
}).replace(/</g, "\\u003c");

// Root metadata: sets metadataBase, brand defaults, and robots without a global
// canonical URL (each indexable page sets its own canonical so child routes are
// never mistakenly canonicalized to "/").
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: "SomeShelf",
  title: "SomeShelf — Track Books, Movies & Series with Friends",
  description:
    "SomeShelf lets you track the books, films and series you're reading and watching, rate and review them, and see what friends are up to — all in one place.",
  keywords: [
    "SomeShelf",
    "Someshelf",
    "book tracker",
    "movie tracker",
    "series tracker",
    "reading list",
    "watchlist",
    "book reviews",
    "book and film library",
    "track books and movies",
  ],
  icons: {
    icon: [
      { url: "/shelf-small.svg", type: "image/svg+xml" },
      { url: "/shelf.ico" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    title: "SomeShelf",
    statusBarStyle: "black",
  },
  openGraph: {
    type: "website",
    url: SITE_URL,
    title: "SomeShelf — Track Books, Movies & Series with Friends",
    description: "Your books, films and series, all on one shelf.",
    siteName: "SomeShelf",
    locale: "en_US",
    images: [
      {
        url: `${SITE_URL}/img/og.png`,
        width: 1200,
        height: 630,
        alt: "SomeShelf — Your books and films, all in one shelf.",
        type: "image/png",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "SomeShelf — Track Books, Movies & Series with Friends",
    description: "Your books, films and series, all on one shelf.",
    images: [
      {
        url: `${SITE_URL}/img/og.png`,
        alt: "SomeShelf — Your books and films, all in one shelf.",
      },
    ],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

// Colors the browser UI (Android address bar, installed-app title bar) to match
// the page background in each color scheme.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0f0f0f" },
    { media: "(prefers-color-scheme: light)", color: "#f7f7f7" },
  ],
};

// Root layout is intentionally provider-free: the (app) group adds the gated
// client providers, while the (public) group adds SSR-safe, ungated providers.
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang={await getLocale()}>
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: SITE_JSON_LD }}
        />
        {children}
      </body>
    </html>
  );
}
