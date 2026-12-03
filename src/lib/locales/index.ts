import { en } from './en'
import { ru } from './ru'
import { ro } from './ro'
import type { Locale } from '../i18n'

export const LOCALE_DICT: Record<Locale, Record<string, string>> = { en, ru, ro }
