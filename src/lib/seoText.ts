import type { Locale } from './i18n'

// <title>/description of the plain public pages, per URL locale. (Entity pages —
// books, films, people, lists — build theirs from catalog data.)

type PageText = { title: string; description: string; og?: string }
export type StaticPage = 'home' | 'discover' | 'about' | 'legal' | 'terms' | 'privacy' | 'deleteAccount'

export const PAGE_TEXT: Record<StaticPage, Record<Locale, PageText>> = {
  home: {
    en: {
      title: 'SomeShelf — Track Books, Movies & Series with Friends',
      description:
        'SomeShelf is an ad-free place to track the books, films, and TV series you read and watch, rate and review them, and see what your friends are into.',
      og: 'Track what you read and watch, rate and review books, films and series, and see what your friends are into — without ads.',
    },
    ru: {
      title: 'SomeShelf — трекер книг, фильмов и сериалов с друзьями',
      description:
        'SomeShelf — место без рекламы, где можно вести учёт прочитанных книг и просмотренных фильмов и сериалов, ставить оценки, писать рецензии и смотреть, чем увлечены друзья.',
      og: 'Отмечайте, что читаете и смотрите, оценивайте и рецензируйте книги, фильмы и сериалы и смотрите, что нравится друзьям — без рекламы.',
    },
    ro: {
      title: 'SomeShelf — urmărește cărți, filme și seriale împreună cu prietenii',
      description:
        'SomeShelf este un loc fără reclame unde îți poți ține evidența cărților citite și a filmelor și serialelor vizionate, le poți nota și recenzia și poți vedea ce le place prietenilor tăi.',
      og: 'Urmărește ce citești și ce vezi, notează și recenzează cărți, filme și seriale și vezi ce le place prietenilor — fără reclame.',
    },
  },
  discover: {
    en: {
      title: 'Discover Books, Movies, Series & Authors | SomeShelf',
      description:
        'Explore trending books, films, TV series, notable authors, directors, curated lists, and reading challenges on SomeShelf.',
    },
    ru: {
      title: 'Открывайте книги, фильмы, сериалы и авторов | SomeShelf',
      description:
        'Популярные книги, фильмы и сериалы, известные авторы и режиссёры, подборки и читательские челленджи на SomeShelf.',
    },
    ro: {
      title: 'Descoperă cărți, filme, seriale și autori | SomeShelf',
      description:
        'Explorează cărți, filme și seriale populare, autori și regizori cunoscuți, liste curatoriate și provocări de lectură pe SomeShelf.',
    },
  },
  about: {
    en: {
      title: 'About SomeShelf — Ad-Free Book, Film & Series Tracker',
      description:
        'Learn about SomeShelf — a small, ad-free place to track the books, films, and TV series you read and watch, rate and review them, and share with friends.',
      og: 'SomeShelf is an ad-free social library for tracking books, films, and TV series with friends.',
    },
    ru: {
      title: 'О SomeShelf — трекер книг, фильмов и сериалов без рекламы',
      description:
        'SomeShelf — небольшое место без рекламы, где можно вести учёт книг, фильмов и сериалов, оценивать и рецензировать их и делиться с друзьями.',
      og: 'SomeShelf — социальная библиотека без рекламы: книги, фильмы и сериалы вместе с друзьями.',
    },
    ro: {
      title: 'Despre SomeShelf — evidență de cărți, filme și seriale, fără reclame',
      description:
        'SomeShelf este un loc mic, fără reclame, unde îți urmărești cărțile, filmele și serialele, le notezi și recenzezi și le împarți cu prietenii.',
      og: 'SomeShelf este o bibliotecă socială fără reclame pentru cărți, filme și seriale, împreună cu prietenii.',
    },
  },
  legal: {
    en: { title: 'Legal | SomeShelf', description: 'Legal information, terms of service, and privacy policy for SomeShelf.' },
    ru: { title: 'Правовая информация | SomeShelf', description: 'Правовая информация, условия использования и политика конфиденциальности SomeShelf.' },
    ro: { title: 'Informații legale | SomeShelf', description: 'Informații legale, termeni și condiții și politica de confidențialitate SomeShelf.' },
  },
  terms: {
    en: { title: 'Terms and Conditions | SomeShelf', description: 'Terms and conditions for using SomeShelf.' },
    ru: { title: 'Условия использования | SomeShelf', description: 'Условия использования SomeShelf.' },
    ro: { title: 'Termeni și condiții | SomeShelf', description: 'Termeni și condiții de utilizare a SomeShelf.' },
  },
  privacy: {
    en: {
      title: 'Privacy Policy | SomeShelf',
      description: 'How SomeShelf handles your account, library, and privacy — no ads, no third-party tracking.',
    },
    ru: {
      title: 'Политика конфиденциальности | SomeShelf',
      description: 'Как SomeShelf работает с вашим аккаунтом, библиотекой и приватностью — без рекламы и сторонних трекеров.',
    },
    ro: {
      title: 'Politica de confidențialitate | SomeShelf',
      description: 'Cum gestionează SomeShelf contul, biblioteca și confidențialitatea ta — fără reclame și fără trackere terțe.',
    },
  },
  deleteAccount: {
    en: { title: 'Deleting your account | SomeShelf', description: 'How to delete your SomeShelf account, what is removed and what is kept.' },
    ru: { title: 'Удаление аккаунта | SomeShelf', description: 'Как удалить аккаунт SomeShelf, что стирается и что остаётся.' },
    ro: { title: 'Ștergerea contului | SomeShelf', description: 'Cum îți ștergi contul SomeShelf, ce se elimină și ce se păstrează.' },
  },
}

export const PAGE_PATH: Record<StaticPage, string> = {
  home: '/',
  discover: '/discover',
  about: '/about',
  legal: '/legal',
  terms: '/legal/terms',
  privacy: '/legal/privacy',
  deleteAccount: '/legal/delete-account',
}
