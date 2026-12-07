import './language-picker.css';
import { getLanguage, t, type Language } from '../i18n';
import catalanFlag from './icons/flag-ca.svg';
import englishFlag from './icons/flag-en.svg';
import spanishFlag from './icons/flag-es.svg';

const languages = {
  en: { name: 'English', flag: englishFlag },
  'es-ES': { name: 'Español', flag: spanishFlag },
  ca: { name: 'Català', flag: catalanFlag },
} satisfies Record<Language, { name: string; flag: string }>;

function flag() {
  const img = document.createElement('img');
  img.alt = '';
  img.draggable = false;
  return img;
}

export function createLanguagePicker(onChange: (locale: Language) => void, signal: AbortSignal) {
  const root = document.createElement('div');
  root.className = 'language-picker';

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'language-trigger';
  trigger.setAttribute('aria-controls', 'language-options');
  trigger.setAttribute('aria-expanded', 'false');
  const caption = document.createElement('span');
  const current = document.createElement('span');
  current.className = 'language-current';
  trigger.append(caption, current);

  const choices = document.createElement('div');
  choices.id = 'language-options';
  choices.className = 'language-options';
  choices.setAttribute('role', 'group');
  choices.hidden = true;
  root.append(trigger, choices);

  const buttons = new Map<Language, HTMLButtonElement>();
  function close(restoreFocus = false) {
    if (choices.hidden) return;
    choices.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus({ preventScroll: true });
  }

  for (const language of ['en', 'es-ES', 'ca'] as const) {
    const { name, flag: source } = languages[language];
    const button = document.createElement('button');
    button.type = 'button';
    button.lang = language;
    const icon = flag();
    icon.src = source;
    const label = document.createElement('span');
    label.textContent = name;
    button.append(icon, label);
    button.addEventListener('click', () => {
      onChange(language);
      close(true);
    });
    choices.append(button);
    buttons.set(language, button);
  }

  trigger.addEventListener('click', () => {
    if (!choices.hidden) return close();
    choices.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    buttons.get(getLanguage())?.focus();
  });
  root.addEventListener('keydown', (event) => {
    if (choices.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const options = [...buttons.values()];
      const focused = document.activeElement;
      const current = options.findIndex(
        (option) =>
          option === focused || (focused === trigger && option === buttons.get(getLanguage())),
      );
      const step = event.key === 'ArrowDown' ? 1 : -1;
      options[(current + step + options.length) % options.length].focus({ preventScroll: true });
    }
  });
  root.addEventListener('focusout', (event) => {
    if (!root.contains(event.relatedTarget as Node | null)) close();
  });
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!event.composedPath().includes(root)) close();
    },
    { signal },
  );

  return {
    element: root,
    localize() {
      const language = getLanguage();
      const { name } = languages[language];
      const label = t('language');
      caption.textContent = label;
      current.textContent = name;
      current.lang = language;
      trigger.setAttribute('aria-label', `${label} · ${name}`);
      choices.setAttribute('aria-label', label);
      for (const [locale, button] of buttons)
        button.setAttribute('aria-pressed', String(locale === language));
    },
    dispose() {
      root.remove();
    },
  };
}
