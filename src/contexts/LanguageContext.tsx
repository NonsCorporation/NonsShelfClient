import React, { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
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

export const LanguageProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // Always start in 'en' during SSR and initial hydration so server HTML and
  // first client render match identically (zero hydration mismatch), then adopt
  // the user's saved or browser language right after mount.
  const [language, setLanguageState] = useState<Language>('en');

  useEffect(() => {
    const saved = localStorage.getItem('language');
    if (saved === 'en' || saved === 'ru' || saved === 'ro') {
      if (saved !== 'en') setLanguageState(saved);
      return;
    }
    const browserLang = navigator.language.split('-')[0];
    if (browserLang === 'ru' || browserLang === 'ro') {
      setLanguageState(browserLang);
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    if (typeof window !== 'undefined') localStorage.setItem('language', lang);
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
