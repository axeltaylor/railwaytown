import { ca } from './ca';
import { en, type MessageKey } from './en';
import { es } from './es';

export type { MessageKey } from './en';

const messages = { en, 'es-ES': es, ca };
export type Language = keyof typeof messages;
export type MessageValues = Record<string, string | number>;

const languageKey = 'railwaytown.language';
let language: Language = 'en';

function supports(value: string | null): value is Language {
  return value !== null && Object.hasOwn(messages, value);
}

function browserLanguage(): Language {
  for (const locale of navigator.languages) {
    const base = locale.toLowerCase().split('-')[0];
    if (base === 'ca' || base === 'en') return base;
    if (base === 'es') return 'es-ES';
  }
  return 'en';
}

export function getLanguage() {
  return language;
}

export function initLanguage(storage?: Storage) {
  let stored: string | null = null;
  try {
    stored = storage?.getItem(languageKey) ?? null;
  } catch {
    // The browser preference still works when storage is unavailable.
  }
  language = supports(stored) ? stored : browserLanguage();
}

export function setLanguage(next: Language, storage?: Storage) {
  language = next;
  try {
    storage?.setItem(languageKey, next);
  } catch {
    // Keep the new language for this visit.
  }
}

export function t(key: MessageKey, values?: MessageValues): string {
  const message = messages[language][key];
  return values
    ? message.replace(/\{(\w+)\}/g, (token, name) => String(values[name] ?? token))
    : message;
}
