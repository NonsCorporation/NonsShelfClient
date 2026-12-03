// Generates the site's Open Graph / Twitter card images, one per UI language:
//   public/img/og.png      (English, the default)
//   public/img/og-ru.png
//   public/img/og-ro.png
//
// The card is an HTML template (scripts/og/template.html — Onest from
// assets/fonts, real covers from public/covers, the Shelf badge) rendered to a
// 1200×630 PNG in headless Chromium, so text in every language uses the real
// brand font. To change the copy, edit TEXT below and re-run.
//
// Needs Playwright with a Chromium build (a dev tool, not an app dependency):
//   npm i --no-save playwright && npx playwright install chromium
// Run: node scripts/generate-og.mjs  (or: npm run generate-og)
import { createRequire } from 'module'
import { readFileSync, writeFileSync, mkdirSync, rmSync, mkdtempSync } from 'fs'
import { join, dirname } from 'path'
import { tmpdir } from 'os'
import { fileURLToPath, pathToFileURL } from 'url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'public/img')

const TEXT = {
  en: {
    file: 'og.png',
    h1: 'Your books and films,<br><em>all in one shelf.</em>',
    tagline: 'Track what you read and watch, rate it, and see what your friends are into.',
    books: 'Books', films: 'Films', series: 'Series',
  },
  ru: {
    file: 'og-ru.png',
    h1: 'Ваши книги и фильмы<br><em>на одной полке.</em>',
    tagline: 'Отмечайте прочитанное, оценивайте и смотрите, чем увлечены друзья.',
    books: 'Книги', films: 'Фильмы', series: 'Сериалы',
  },
  ro: {
    file: 'og-ro.png',
    h1: 'Cărțile și filmele tale,<br><em>pe un singur raft.</em>',
    tagline: 'Urmărește ce citești și ce vezi, notează și vezi ce le place prietenilor.',
    books: 'Cărți', films: 'Filme', series: 'Seriale',
  },
}

let chromium
try {
  ;({ chromium } = createRequire(import.meta.url)('playwright'))
} catch {
  console.error('Playwright is required: npm i --no-save playwright && npx playwright install chromium')
  process.exit(1)
}

const template = readFileSync(join(root, 'scripts/og/template.html'), 'utf8')
const rootUrl = pathToFileURL(root).href.replace(/\/$/, '')
mkdirSync(outDir, { recursive: true })
const tmp = mkdtempSync(join(tmpdir(), 'og-'))

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
  for (const [lang, t] of Object.entries(TEXT)) {
    const html = template
      .replaceAll('{{ROOT}}', rootUrl)
      .replaceAll('{{LANG}}', lang)
      .replace('{{H1}}', t.h1)
      .replace('{{TAGLINE}}', t.tagline)
      .replace('{{BOOKS}}', t.books)
      .replace('{{FILMS}}', t.films)
      .replace('{{SERIES}}', t.series)
    const file = join(tmp, `${lang}.html`)
    writeFileSync(file, html)
    await page.goto(pathToFileURL(file).href, { waitUntil: 'load' })
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: join(outDir, t.file) })
    console.log('wrote', join('public/img', t.file))
  }
} finally {
  await browser.close()
  rmSync(tmp, { recursive: true, force: true })
}
