import React, { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { localePath, splitLocale } from '../lib/i18n';
import { PAGE_TEXT } from '../lib/seoText';
import { en } from '../lib/locales/en';
import { ru } from '../lib/locales/ru';
import { ro } from '../lib/locales/ro';

export type Language = 'en' | 'ru' | 'ro';

const translations: Record<Language, Record<string, string>> = { en, ru, ro };

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: ReactNode; initialLanguage?: Language }> = ({
  children,
  initialLanguage = 'en',
}) => {
  const router = useRouter();
  const pathname = usePathname();
  // A /ru or /ro URL fixes the language (the server rendered it that way). On
  // unprefixed URLs the provider starts in 'en' during SSR and hydration so the
  // server HTML and first client render match, then adopts the user's saved or
  // browser language right after mount.
  const [language, setLanguageState] = useState<Language>(initialLanguage);

  useEffect(() => {
    if (initialLanguage !== 'en') return;
    const saved = localStorage.getItem('language');
    if (saved === 'en' || saved === 'ru' || saved === 'ro') {
      if (saved !== 'en') setLanguageState(saved);
      return;
    }
    const browserLang = navigator.language.split('-')[0];
    if (browserLang === 'ru' || browserLang === 'ro') {
      setLanguageState(browserLang);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Back/forward (or a link) between /ru/… and /ro/… switches the language.
  const urlLocale = splitLocale(pathname || '/').locale;
  const [seenUrlLocale, setSeenUrlLocale] = useState(urlLocale);
  if (urlLocale !== seenUrlLocale) {
    setSeenUrlLocale(urlLocale);
    if (urlLocale && urlLocale !== 'en') setLanguageState(urlLocale);
  }

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  // The server titles the tab by URL locale only. Translate the fixed page titles
  // to the chosen language, and again whenever a navigation puts one back. Titles
  // built from catalog data (a book, a person) match nothing and are left alone.
  useEffect(() => {
    const translateTitle = () => {
      const page = Object.values(PAGE_TEXT).find((text) =>
        Object.values(text).some(({ title }) => title === document.title),
      );
      if (page && page[language].title !== document.title) document.title = page[language].title;
    };
    translateTitle();
    const observer = new MutationObserver(translateTitle);
    observer.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => observer.disconnect();
  }, [language]);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    if (typeof window !== 'undefined') localStorage.setItem('language', lang);
    // On a localized URL keep the address in step with the language.
    const { locale, path } = splitLocale(window.location.pathname);
    if (locale && locale !== lang) {
      router.replace(localePath(path, lang) + window.location.search + window.location.hash, { scroll: false });
    }
  };

  const t = (key: string, variables?: Record<string, string | number>): string => {
    const dict = translations[language];
    const fallback = translations['en'];

    if (!(key in dict) && !(key in fallback)) {
      console.warn(`Translation key not found: ${key}`);
      return key;
    }

    let translation: string = dict[key] ?? fallback[key];

    if (variables) {
      Object.entries(variables).forEach(([name, value]) => {
        translation = translation.replace(`{${name}}`, String(value));
      });
    }
    return translation;
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (context === undefined) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};
