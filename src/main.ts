import './playroom.css';
import './ui/start-menu.css';
import { startDemo } from './engine/demo';
import { startPlayroom } from './engine/playroom';
import {
  getLanguage,
  initLanguage,
  setLanguage,
  t,
  type MessageKey,
  type MessageValues,
} from './i18n';
import { createLanguagePicker } from './ui/language-picker';
import { isChristmasSeason, nextLocalMidnight } from './ui/season';
import {
  openPlayroom,
  readTown,
  townSlots,
  type TownHistory,
  type TownSlot,
} from './world/history';

const menu = document.querySelector<HTMLElement>('#start-menu')!;
const host = document.querySelector<HTMLElement>('#playroom')!;
const demo = menu.querySelector<HTMLElement>('.start-menu-demo')!;
const logo = menu.querySelector<HTMLImageElement>('.start-menu-logo')!;
const greeting = menu.querySelector<HTMLElement>('.start-menu-greeting')!;
const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')!;
const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!;
const newTown = menu.querySelector<HTMLButtonElement>('#new-town')!;
const loadTown = menu.querySelector<HTMLButtonElement>('#load-town')!;
const resume = menu.querySelector<HTMLButtonElement>('#continue-town')!;
const saveAs = menu.querySelector<HTMLButtonElement>('#save-town')!;
const message = menu.querySelector<HTMLElement>('.start-menu-message')!;
const menuActions = menu.querySelector<HTMLElement>('.start-menu-actions')!;
const picker = menu.querySelector<HTMLDialogElement>('dialog')!;
const title = picker.querySelector<HTMLElement>('#slot-title')!;
const note = picker.querySelector<HTMLElement>('#slot-note')!;
const choices = picker.querySelector<HTMLElement>('#slot-choices')!;
const cancel = picker.querySelector<HTMLButtonElement>('.slot-cancel')!;
const events = new AbortController();
const { signal } = events;
const storage = localSave();
type Action = 'new' | 'load' | 'copy';
const headings = { new: 'newHeading', load: 'loadHeading', copy: 'saveTown' } as const;
let menuStatus: { key: MessageKey; values?: MessageValues } | undefined;
let action: Action = 'new';
let active: TownHistory | undefined;
let game: ReturnType<typeof startPlayroom> | undefined;
let stopDemo: (() => void) | undefined;
let christmas: boolean | undefined;
let seasonTimer = 0;
initLanguage(storage);
const languagePicker = createLanguagePicker((next) => {
  const changed = next !== getLanguage();
  setLanguage(next, storage);
  if (changed) localize();
}, signal);

function localSave() {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function updateMenu() {
  newTown.disabled = false;
  newTown.classList.toggle('start-button-primary', !active);
  loadTown.disabled = !townSlots.some((slot) => readTown(storage, slot).town);
  resume.hidden = saveAs.hidden = !active;
  if (active) resume.textContent = t('continueTown', { slot: active.slot });
}

function renderMenuStatus() {
  message.textContent = menuStatus ? t(menuStatus.key, menuStatus.values) : '';
}

function setMenuStatus(key?: MessageKey, values?: MessageValues) {
  menuStatus = key ? { key, values } : undefined;
  renderMenuStatus();
}

function localize() {
  document.documentElement.lang = getLanguage();
  document.title = t('pageTitle');
  document.querySelector<HTMLMetaElement>('meta[name="description"]')!.content = t('description');
  greeting.textContent = t('christmasGreeting');
  newTown.textContent = t('newTown');
  loadTown.textContent = t('loadTown');
  saveAs.textContent = t('saveTown');
  cancel.textContent = t('cancel');
  demo.setAttribute('aria-label', t('demoLabel'));
  menu.querySelector('.start-menu-maker')!.setAttribute('aria-label', t('makerLabel'));
  host.setAttribute('aria-label', t('playroomLabel'));
  updateMenu();
  renderMenuStatus();
  languagePicker.localize();
  game?.localize();
}

function showDemo() {
  try {
    stopDemo = startDemo(demo, christmas);
  } catch (error) {
    console.error('Could not render the demo town', error);
    setMenuStatus('demoUnavailable');
  }
}

function refreshSeason() {
  const now = new Date();
  const next = isChristmasSeason(now);
  if (christmas !== next) {
    christmas = next;
    menu.classList.toggle('christmas', christmas);
    greeting.hidden = !christmas;
    logo.src = favicon.href = christmas
      ? '/start-menu/railway-town-christmas.webp'
      : '/start-menu/railway-town.webp';
    themeColor.content = christmas ? '#f3f6f1' : '#fcf6e8';
    if (stopDemo) {
      stopDemo();
      stopDemo = undefined;
      showDemo();
    }
  }
  window.clearTimeout(seasonTimer);
  seasonTimer = window.setTimeout(refreshSeason, nextLocalMidnight(now).getTime() - now.getTime());
}

function returnToMenu() {
  game?.pause();
  host.hidden = true;
  menu.hidden = false;
  setMenuStatus(active?.persisted ? undefined : 'townUnsaved');
  updateMenu();
  refreshSeason();
  showDemo();
  resume.focus();
}

function play(town: TownHistory, create = false, replacing = false) {
  stopDemo?.();
  stopDemo = undefined;
  menu.hidden = true;
  host.hidden = false;
  try {
    if (game && active === town) game.resume();
    else {
      game?.dispose();
      game = undefined;
      game = startPlayroom(host, town, returnToMenu);
    }
    if (create && !town.save() && replacing) {
      game.dispose();
      game = undefined;
      returnToMenu();
      setMenuStatus('replaceFailed');
      return;
    }
    active = town;
    host.querySelector<HTMLElement>('#railway-canvas')?.focus();
  } catch (error) {
    console.error('Could not open Railway Town', error);
    host.replaceChildren();
    returnToMenu();
    setMenuStatus('playroomUnavailable');
    (active ? resume : newTown).focus();
  }
}

function choose(slot: TownSlot, expected: string | null, confirmed = false) {
  const { town, raw } = readTown(storage, slot);
  if (expected !== raw) {
    listSlots('slotChanged');
    return;
  }
  const overwrite = action !== 'load' && !!town;
  const leavingUnsaved = action !== 'copy' && active && !active.persisted;
  if (!confirmed && (overwrite || leavingUnsaved)) {
    title.textContent = overwrite ? t('replaceHeading', { slot }) : t('leaveHeading');
    note.textContent = [
      overwrite ? t('replaceNote', { slot }) : '',
      leavingUnsaved ? t('leaveNote') : '',
    ]
      .join(' ')
      .trim();
    const replace = document.createElement('button');
    replace.className = 'start-button';
    replace.textContent = t(overwrite ? 'replaceTown' : 'leaveTown');
    replace.onclick = () => choose(slot, expected, true);
    choices.replaceChildren(replace);
    cancel.focus();
    return;
  }

  if (action === 'copy') {
    if (!active?.saveAs(slot, expected)) {
      listSlots('saveFailed');
      return;
    }
    picker.close();
    setMenuStatus('savedTown', { slot });
    updateMenu();
    resume.focus();
    return;
  }
  picker.close();
  play(
    openPlayroom(storage, action === 'load' ? 'saved' : 'new', slot, isChristmasSeason()),
    action === 'new',
    overwrite,
  );
}

function listSlots(status?: MessageKey) {
  title.textContent = t(headings[action]);
  note.textContent = status ? t(status) : '';
  choices.replaceChildren();
  for (const slot of townSlots) {
    const { town, raw } = readTown(storage, slot);
    const button = document.createElement('button');
    button.className = 'start-button slot-choice';
    button.disabled = (action === 'load' && !town) || (action === 'copy' && active?.slot === slot);
    const label = document.createElement('span');
    label.textContent = t('slot', { slot });
    const detail = document.createElement('small');
    if (town) {
      const layout = town.current;
      const count =
        layout.segments.length +
        (layout.tracks ?? []).reduce((n, track) => n + track.segments.length, 0);
      detail.textContent = t(count === 1 ? 'oneTrackPiece' : 'trackPieceCount', { count });
    } else detail.textContent = t('empty');
    if (active?.slot === slot) detail.textContent = t('current', { detail: detail.textContent });
    button.append(label, detail);
    button.onclick = () => choose(slot, raw);
    choices.append(button);
  }
}

function pick(next: Action) {
  action = next;
  listSlots();
  picker.showModal();
}

newTown.addEventListener('click', () => pick('new'), { signal });
loadTown.addEventListener('click', () => pick('load'), { signal });
saveAs.addEventListener('click', () => pick('copy'), { signal });
resume.addEventListener(
  'click',
  () => {
    if (active) play(active);
  },
  { signal },
);
cancel.addEventListener('click', () => picker.close(), { signal });
function refresh() {
  updateMenu();
  if (picker.open) listSlots();
}
window.addEventListener('storage', refresh, { signal });
window.addEventListener('pageshow', refresh, { signal });
window.addEventListener('pageshow', refreshSeason, { signal });
document.addEventListener(
  'visibilitychange',
  () => {
    if (!document.hidden) refreshSeason();
  },
  { signal },
);
menuActions.after(languagePicker.element);
localize();
refreshSeason();
showDemo();
import.meta.hot?.dispose(() => {
  events.abort();
  window.clearTimeout(seasonTimer);
  languagePicker.dispose();
  game?.dispose();
  stopDemo?.();
});
