# nons-library (SomeShelf)

React client-side app (Next.js App Router) for tracking books and films —
shelves, favorites, ratings, and a shared catalog. It talks to one backend,
[someshelf-server](../someshelf-server), which also owns accounts and sign-in.

## Routing

Real Next.js App Router file-based routes live under `src/app/`, split into two
route groups:

**`(app)` — the signed-in application** (client-only, behind the `RequireAuth`
SSO gate). `src/app/(app)/providers.tsx` holds the provider tree and renders
nothing until mounted, because the Language/Preferences contexts read
`localStorage` during render. Behavior is unchanged from the SPA.

| Route | Screen |
|---|---|
| `/` | Feed |
| `/library` | Home (shelves) |
| `/discover` | Discover |
| `/calendar` | Calendar |
| `/librarians`, `/librarian/edit/[id]` | Librarian dashboard |
| `/shelf/[id]` | Media detail (legacy numeric-id links) |
| `/p/[uuid]` | Person |
| `/u/[id]` | User profile |

**`(public)` — server-rendered, no auth gate** (for SEO):

| Route | Screen |
|---|---|
| `/b/[id]` | Book detail |
| `/m/[id]` | Film/series detail |

`/b` and `/m` are **Server Components** (`src/lib/mediaRoute.tsx`): they fetch
public catalog data server-side (`src/lib/serverApi.ts`), emit per-page
`<title>`/description/OpenGraph (`generateMetadata`) and schema.org JSON-LD
(`src/lib/jsonld.ts`), and render `MediaOne` with that data as initial state — so
the title, synopsis, author, cast and editions are in the server HTML for
crawlers. The interactive controls (shelf, rating, review, favorite, edit) are a
client overlay: signed-in users get them after hydration; logged-out visitors
get a sign-in call-to-action. Personal signals are fetched client-side via
`libraryService.getSignals`.

Navigation runs on Next's router via a thin compatibility layer in
`src/lib/router.tsx` that keeps the old `react-router-dom` API (`Link to=`,
`useNavigate`, `useParams`, `useSearchParams`).

```
npm install
npm run dev          # http://localhost:5173
```

`.env.local` for development (browser-exposed vars use the `NEXT_PUBLIC_` prefix;
the others are read only on the Next.js server):

```
NEXT_PUBLIC_LIBRARY_API_URL=http://localhost:8081   # this app's backend (browser): accounts, catalog, shelves, friends
LIBRARY_SERVER_URL=http://localhost:8081            # server-side base for SSR catalog fetches (no same-origin on the server)
NEXT_PUBLIC_SITE_URL=http://localhost:5173          # canonical/OpenGraph origin for SSR pages (prod: https://someshelf.com)
```

> **Backend dependency:** SSR pages fetch catalog data with no cookie, so
> `nons-library-server` serves `GET /api/media/:id`, `/editions`, `/episodes`
> and `/media/:id/credits` from a **public, optional-auth, rate-limited** group
> (`PUBLIC_READ_RATE_LIMIT`, default 120 req/min/IP). Personal data and writes
> stay behind `RequireAuth`.

## Docker (self-hosting)

The `Dockerfile` builds the app as a Next.js `standalone` server (three stages:
install, build, a small runtime image running as a non-root user).

```
docker build -t someshelf-client \
  --build-arg NEXT_PUBLIC_SITE_URL=https://someshelf.com \
  --build-arg NEXT_PUBLIC_LIBRARY_API_URL= \
  .
docker run -d --name someshelf-client -p 3000:3000 \
  -e LIBRARY_SERVER_URL=http://library-server:8081 \
  someshelf-client
```

- `NEXT_PUBLIC_*` values are inlined into the JavaScript at **build** time, so
  they are `--build-arg`s (`NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_LIBRARY_API_URL`,
  `NEXT_PUBLIC_GOOGLE_BOOKS_KEY`, `NEXT_PUBLIC_LEGAL_EMAIL`). Changing one means rebuilding the image.
- `LIBRARY_SERVER_URL` is read at **run** time: where the Next.js server reaches
  the library server for the SSR pages (`/b`, `/m`, `/p`, `/list`) and the
  sitemap. Inside Docker that is the container's address, not `localhost`.
- With an empty `NEXT_PUBLIC_LIBRARY_API_URL` the browser calls `/api/*` on the
  site's own origin, so the reverse proxy in front (nginx, Caddy, …) must send
  `/api/*` to the library server and everything else to this container (port 3000).
- The image has a `HEALTHCHECK` on `/robots.txt`.

## Architecture: who talks to whom

```
browser ──► Next.js (this repo) ──► someshelf-server ──► PostgreSQL
   │              (SSR pages)          localhost:8081
   └───────────────────────────────────►  accounts, catalog, shelves, social
```

There is one backend and it is its own identity provider. (An earlier setup used
a separate "nons" service for accounts; it has been removed.)

## Calling the API

`src/lib/api.ts` has the helpers. They send `credentials: 'include'`, so the
HttpOnly session cookies ride along; there is no token handling in JavaScript.

```ts
import { authedFetch } from '../lib/api'

const res = await authedFetch('/api/media?q=matrix&limit=100')
const { items } = await res.json()
```

- `authedFetch` renews an expired session once on a 401, and only then treats
  the person as signed out.
- `authApi` is for `/api/auth/*`: there a 401 means a wrong password and comes
  back as it is.

## Deleting an account

Settings has **Delete account** (`src/components/settings/DeleteAccount.tsx`),
and `/legal/delete-account` is the public page saying what goes and what stays.
App stores ask for that address. The deleting itself is the server's: when it
changes what it removes or keeps, change the page and the privacy policy too.
