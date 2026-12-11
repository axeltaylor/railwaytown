import './style.css';
import { t, type MessageKey } from '../i18n';
import {
  BASIC_TRACK_KINDS,
  TRACK_FEATURES,
  TRAY_TRACK_KINDS,
  TRACK_KINDS,
  TRACK_VARIANTS,
  isGroundTrack,
  type TrackFeature,
  type TrackKind,
  type Variant,
} from '../track/path';
import { SCENERY_KINDS, type SceneryKind } from '../world/layout';

import type { Cap } from '../world/placement';
import type { SwapChoice } from '../world/track-edits';
import swapIcon from './icons/action-swap.svg';
import busIcon from './icons/action-bus.svg';
import followIcon from './icons/action-follow.svg';
import milkIcon from './icons/action-milk.svg';
import optionsIcon from './icons/action-options.svg';
import pauseIcon from './icons/action-pause.svg';
import playIcon from './icons/action-play.svg';
import printIcon from './icons/action-print.svg';
import rampsIcon from './icons/action-ramps.svg';
import removeIcon from './icons/action-remove.svg';
import turnIcon from './icons/action-turn.svg';
import closeLoopIcon from './icons/close-loop.svg';
import cameraIcon from './icons/camera.svg';
import zoomInIcon from './icons/zoom-in.svg';
import zoomOutIcon from './icons/zoom-out.svg';
import tableTurnIcon from './icons/table-turn.svg';
import trainViewIcon from './icons/train-view.svg';
import fromAboveIcon from './icons/from-above.svg';
import menuIcon from './icons/menu.svg';
import showTownIcon from './icons/show-town.svg';
import undoIcon from './icons/undo.svg';

export type Tool = 'track' | 'scenery' | 'train';
export interface UIState {
  canUndo?: boolean;
  canCloseLoop?: boolean;
  playing?: boolean;
  above?: boolean;
  trainView?: boolean;
  following?: boolean;
  wagon?: boolean;
  loaded?: boolean;
  santaSleigh?: boolean;
  crossing?: 'ready' | 'waiting' | 'moving';
  selected?: {
    type: 'track' | 'scenery' | 'train' | 'bus';
    piece:
      | TrackKind
      | TrackFeature
      | SceneryKind
      | 'bus'
      | 'engine'
      | 'santa-sleigh'
      | 'coach'
      | 'wagon';
    id: string;
    variant?: Variant;
    removeBlocked?: 'removeEndOnly' | 'keepTrack' | 'keepTrain' | 'removeBusWithCrossing';
    addRamps?: boolean;
    heightAction?: 'Raise' | 'Lower';
    swaps?: SwapChoice[];
    moveTrain?: boolean;
    canRotate?: boolean;
    feature?: TrackFeature;
    cargo?: boolean;
  } | null;
}
export interface UICallbacks {
  loadImages(keys: readonly string[]): void;
  returnToMenu(): void;
  undo(): void;
  showTown(): void;
  toggleAbove(cap?: Cap): void;
  toggleTrainView(): void;
  zoomBy(factor: number): void;
  rotateTable(step: number, cap?: Cap): void;
  toggleFollow(): void;
  findLoop(cap?: Cap): void;
  buildLoop(): void;
  cancelLoop(): void;
  removeSelection(): void;
  revealSelection(menu: DOMRectReadOnly): void;
  restoreSelectionView(): void;
  addRamps(): void;
  previewHeight(): boolean;
  buildHeightPreview(): void;
  cancelHeightPreview(): void;
  swap(choice: SwapChoice): void;
  moveTrain(): void;
  capHeightAction(cap: Cap): 'Raise' | 'Lower' | undefined;
  changeCapHeight(cap: Cap): void;
  openCap(cap: Cap): void;
  closeCap(): void;
  previewTrack(kind: TrackKind, cap: Cap): void;
  clearSelection?(): void;
  chooseTrack(kind: TrackKind, cap?: Cap): boolean | void;
  addFeature(feature: TrackFeature): void;
  removeFeature(): void;
  letBusCross(): void;
  toggleWagon(): void;
  toggleSantaSleigh(): void;
  toggleMilk(): void;
  confirmPlacement(): void;
  rotate(): void;
  cancelPlacement(): void;
  addScenery(kind: SceneryKind): void;
  toggleTrain(): void;
  setVariant(variant: Variant): void;
  printPreview(): string | undefined;
  downloadSTL(): void;
  selectTool?(tool: Tool): void;
}

const toolbarLabels = {
  'toy-menu': 'mainMenu',
  'toy-undo': 'undo',
  'toy-loop-trigger': 'closeLoop',
  'toy-show-town': 'showTown',
  'toy-above': 'above',
  'toy-camera-menu': 'cameraControls',
} as const;

const cameraActions = [
  ['zoom-in', 'zoomIn', zoomInIcon],
  ['zoom-out', 'zoomOut', zoomOutIcon],
  ['turn-left', 'turnTableLeft', tableTurnIcon],
  ['turn-right', 'turnTableRight', tableTurnIcon],
  ['find-train', 'findTrain', followIcon],
  ['train-view', 'trainView', trainViewIcon],
] as const;

const dockTools = [
  ['track', 'left', 'trackPieces'],
  ['scenery', 'tree', 'scenery'],
  ['train', 'engine', 'train'],
] as const;

function toolbarButton(className: keyof typeof toolbarLabels, icon: string, attributes = '') {
  return `<button class="toy-toolbar-button ${className}" type="button" ${attributes}>
    <img src="${icon}" alt="" draggable="false">
    <span class="toy-toolbar-label" aria-hidden="true"></span>
  </button>`;
}

export function createUI(
  container: HTMLElement,
  callbacks: UICallbacks,
  images: Record<string, string>,
  initialBuildVariant: Variant = 'classic',
) {
  const root = document.createElement('div');
  root.className = 'toy-ui';
  root.innerHTML = `
    <div class="toy-toolbar" role="group">
      <div class="toy-toolbar-group">
        ${toolbarButton('toy-menu', menuIcon)}
        ${toolbarButton('toy-undo', undoIcon)}
        ${toolbarButton('toy-loop-trigger', closeLoopIcon, 'hidden')}
      </div>
      <div class="toy-toolbar-group toy-toolbar-view">
        ${toolbarButton('toy-show-town', showTownIcon)}
        ${toolbarButton('toy-above', fromAboveIcon, 'aria-pressed="false"')}
        ${toolbarButton('toy-camera-menu', cameraIcon, 'aria-expanded="false" aria-controls="toy-camera-panel"')}
        <div class="toy-camera-panel" id="toy-camera-panel" role="group" hidden>
          ${cameraActions
            .map(
              ([action, , icon]) =>
                `<button type="button" class="toy-camera-action toy-camera-${action}" data-camera="${action}"><img src="${icon}" alt="" draggable="false"><span></span></button>`,
            )
            .join('')}
        </div>
      </div>
    </div>
    <div class="toy-fan" role="group" hidden></div>
    <div class="toy-bottom">
      <div class="toy-panel" id="toy-panel" role="group" hidden></div>
      <div class="toy-selection" role="group" hidden></div>
      <div class="toy-panel toy-placement" role="group" hidden>
        <button type="button" class="toy-action toy-rotate"></button>
        <button type="button" class="toy-action toy-place"></button>
        <button type="button" class="toy-action toy-cancel-placement"></button>
      </div>
      <div class="toy-panel toy-loop-panel" role="group" hidden>
        <span class="toy-loop-message" role="status"></span>
        <button type="button" class="toy-action toy-build-loop"></button>
        <button type="button" class="toy-close toy-cancel-loop">×</button>
      </div>
      <nav class="toy-dock"></nav>
    </div>
    <div class="toy-live" role="status" aria-live="polite"></div>`;
  container.appendChild(root);

  const toolbar = root.querySelector<HTMLElement>('.toy-toolbar')!;
  const toolbarButtons = toolbar.querySelectorAll<HTMLButtonElement>('.toy-toolbar-button');
  let touchLabel: HTMLButtonElement | undefined;
  let touchLabelTimer: ReturnType<typeof setTimeout> | undefined;

  function clearTouchLabel() {
    clearTimeout(touchLabelTimer);
    touchLabel?.classList.remove('is-tap-label');
    touchLabel = undefined;
  }

  for (const control of toolbarButtons) {
    const resetLabel = () => control.classList.remove('is-label-dismissed');
    control.addEventListener('pointerenter', resetLabel);
    control.addEventListener('focus', resetLabel);
  }
  root.addEventListener('click', (event) => {
    if (!(event instanceof PointerEvent) || event.pointerType !== 'touch' || container.hidden)
      return;
    const control = (event.target as Element).closest<HTMLButtonElement>('.toy-toolbar-button');
    if (!control?.isConnected || control.getAttribute('aria-expanded') === 'true') return;
    clearTouchLabel();
    touchLabel = control;
    control.classList.remove('is-label-dismissed');
    control.classList.add('is-tap-label');
    touchLabelTimer = setTimeout(clearTouchLabel, 1600);
  });

  root.querySelector('.toy-menu')!.addEventListener('click', callbacks.returnToMenu);
  const undo = root.querySelector<HTMLButtonElement>('.toy-undo')!;
  const loopTrigger = root.querySelector<HTMLButtonElement>('.toy-loop-trigger')!;
  const loopPanel = root.querySelector<HTMLElement>('.toy-loop-panel')!;
  const loopMessage = root.querySelector<HTMLElement>('.toy-loop-message')!;
  const buildLoop = root.querySelector<HTMLButtonElement>('.toy-build-loop')!;
  const dock = root.querySelector<HTMLElement>('.toy-dock')!;
  const fan = root.querySelector<HTMLElement>('.toy-fan')!;
  const above = root.querySelector<HTMLButtonElement>('.toy-above')!;
  const cameraMenu = root.querySelector<HTMLButtonElement>('.toy-camera-menu')!;
  const cameraPanel = root.querySelector<HTMLElement>('.toy-camera-panel')!;
  const cameraFollow = cameraPanel.querySelector<HTMLButtonElement>('.toy-camera-find-train')!;
  const cameraTrain = cameraPanel.querySelector<HTMLButtonElement>('.toy-camera-train-view')!;
  function setCameraOpen(open: boolean) {
    cameraPanel.hidden = !open;
    cameraMenu.setAttribute('aria-expanded', String(open));
  }
  cameraMenu.addEventListener('click', () => setCameraOpen(!!cameraPanel.hidden));
  root.querySelector('.toy-show-town')!.addEventListener('click', () => {
    setCameraOpen(false);
    callbacks.showTown();
  });
  above.addEventListener('click', () => {
    setCameraOpen(false);
    callbacks.toggleAbove(activeCap ?? undefined);
  });
  for (const el of cameraPanel.querySelectorAll<HTMLButtonElement>('button')) {
    el.addEventListener('click', () => {
      switch (el.dataset.camera) {
        case 'zoom-in':
          callbacks.zoomBy(1.28);
          break;
        case 'zoom-out':
          callbacks.zoomBy(1 / 1.28);
          break;
        case 'turn-left':
          callbacks.rotateTable(-1, activeCap ?? undefined);
          break;
        case 'turn-right':
          callbacks.rotateTable(1, activeCap ?? undefined);
          break;
        case 'find-train':
          setCameraOpen(false);
          callbacks.toggleFollow();
          cameraMenu.focus();
          break;
        case 'train-view':
          setCameraOpen(false);
          callbacks.toggleTrainView();
          cameraMenu.focus();
          break;
      }
    });
  }
  const closeCameraOutside = (event: PointerEvent) => {
    if (
      !cameraPanel.hidden &&
      !cameraPanel.contains(event.target as Node) &&
      !cameraMenu.contains(event.target as Node)
    )
      setCameraOpen(false);
  };
  document.addEventListener('pointerdown', closeCameraOutside);
  const panel = root.querySelector<HTMLElement>('.toy-panel')!;
  const selectionBar = root.querySelector<HTMLElement>('.toy-selection')!;
  const placement = root.querySelector<HTMLElement>('.toy-placement')!;
  const place = placement.querySelector<HTMLButtonElement>('.toy-place')!;
  place.addEventListener('click', () => callbacks.confirmPlacement());
  const rotate = placement.querySelector<HTMLButtonElement>('.toy-rotate')!;
  rotate.addEventListener('click', callbacks.rotate);
  placement
    .querySelector('.toy-cancel-placement')!
    .addEventListener('click', () => callbacks.cancelPlacement());
  const live = root.querySelector<HTMLElement>('.toy-live')!;
  const dockButtons = new Map<Tool, HTMLButtonElement>();
  let state: UIState = {};
  let loopState: 'idle' | 'searching' | 'preview' = 'idle';
  let loopCount: number | undefined;
  let tray: Tool | 'cap' | 'selection' | null = null;
  let activeCap: Cap | null = null;
  let placementKind: SceneryKind | TrackFeature | 'track' | null = null;
  let snapCaps: readonly Cap[] = [];
  const capButtons = new Map<string, HTMLButtonElement>();
  const capChoices = new Map<TrackKind, HTMLButtonElement>();
  type FanChoice = { kind: TrackKind; x: number; y: number; angle: number };
  let fanChoices: FanChoice[] = [];
  type CapProjection = {
    cap: Cap;
    x: number;
    y: number;
    visible: boolean;
    kinds: readonly TrackKind[];
    getFan?: () => FanChoice[];
  };
  let latestCaps: CapProjection[] = [];
  const capKey = (cap: Cap) => `${cap.route}:${cap.end}`;
  const sameCap = (a: Cap | null | undefined, b: Cap | null | undefined) =>
    !!a && !!b && capKey(a) === capKey(b);
  let panelKey = '';
  let selectionMenuOpen = false;
  type PanelView = 'main' | 'options' | 'style' | 'height' | 'swap' | 'print' | 'build-style';
  let panelView: PanelView = 'main';
  const selectionTriggers = {
    height: 'toy-height',
    options: 'toy-options',
    style: 'toy-style',
    swap: 'toy-swap',
  } as const;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let buildVariant: Variant = initialBuildVariant;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let liveMessage: { key: MessageKey; piece?: SceneryKind } | undefined;

  function image(key: string) {
    const img = document.createElement('img');
    if (images[key]) img.src = images[key];
    img.alt = '';
    img.draggable = false;
    return img;
  }

  function button(label: string, cls: string, action: () => void) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = cls;
    el.setAttribute('aria-label', label);
    el.title = label;
    el.addEventListener('click', action);
    return el;
  }

  function setActionLabel(el: HTMLButtonElement, label: string, text = label) {
    if (el.getAttribute('aria-label') !== label) el.setAttribute('aria-label', label);
    if (!el.classList.contains('toy-selection-action') && el.title !== label) el.title = label;
    const caption = el.querySelector('span')!;
    if (caption.textContent !== text) caption.textContent = text;
  }

  function action(label: string, cls: string, run: () => void, icon?: string) {
    const el = button(label, cls ? 'toy-action ' + cls : 'toy-action', run);
    if (icon) {
      const img = document.createElement('img');
      img.alt = '';
      img.draggable = false;
      img.src = icon;
      el.appendChild(img);
    }
    el.appendChild(document.createElement('span'));
    setActionLabel(el, label);
    return el;
  }

  function showPanel(view: PanelView, focus: string) {
    if (panelView === 'height' && view !== 'height') callbacks.cancelHeightPreview();
    panelView = view;
    render();
    if (tray === 'selection' && view !== 'main') {
      callbacks.revealSelection(panel.getBoundingClientRect());
      if (view !== 'print' && view !== 'build-style') animateSelectionMenu(selectionTriggers[view]);
    }
    if (focus) panel.querySelector<HTMLButtonElement>(focus)?.focus();
  }

  function animateSelectionMenu(trigger: string) {
    if (reducedMotion.matches) return;
    const anchor = selectionBar.querySelector('.' + trigger)?.getBoundingClientRect();
    if (!anchor) return;
    const choices = [...panel.querySelectorAll<HTMLButtonElement>('button')];
    const targets = choices.map((choice) => choice.getBoundingClientRect());
    choices.forEach((choice, index) => {
      const target = targets[index];
      const x = anchor.left + (anchor.width - target.width) / 2 - target.left;
      const y = anchor.top + (anchor.height - target.height) / 2 - target.top;
      choice.style.pointerEvents = 'none';
      const animation = choice.animate(
        [
          { transform: `translate(${x}px, ${y}px) scale(.5)`, opacity: 0 },
          {
            transform: `translate(${-x * 0.045}px, ${-y * 0.055}px) scale(1.035)`,
            opacity: 1,
            offset: 0.8,
          },
          { transform: 'none', opacity: 1 },
        ],
        {
          duration: 250,
          delay: index * 22,
          easing: 'cubic-bezier(.22, 1, .36, 1)',
          fill: 'backwards',
        },
      );
      const enablePointer = () => choice.style.removeProperty('pointer-events');
      animation.finished.then(enablePointer, enablePointer);
    });
  }

  function returnToSelection(trigger: string) {
    showPanel('main', '');
    selectionBar.querySelector<HTMLButtonElement>('.' + trigger)?.focus();
  }

  function backPanel() {
    if (panelView === 'print') showPanel('options', '.toy-print');
    else if (panelView === 'build-style') showPanel('main', '.toy-build-style');
    else if (panelView !== 'main') returnToSelection(selectionTriggers[panelView]);
  }

  function closeTray(returnFocus = false) {
    const previous = tray;
    const focusCap =
      previous === 'cap' && activeCap ? capButtons.get(capKey(activeCap)) : undefined;
    tray = null;
    panelView = 'main';
    if (previous === 'cap') {
      activeCap = null;
      callbacks.closeCap();
    }
    if (previous === 'selection') callbacks.clearSelection?.();
    render();
    if (returnFocus) {
      if (focusCap && !focusCap.hidden) focusCap.focus();
      else if (previous === 'selection') container.querySelector('canvas')?.focus();
      else if (previous) dockButtons.get(previous === 'cap' ? 'track' : previous)?.focus();
    }
  }

  function openTool(tool: Tool) {
    cancelActiveLoop();
    panelView = 'main';
    const opening = tray !== tool;
    if (tray === 'cap') {
      activeCap = null;
      callbacks.closeCap();
    }
    callbacks.cancelPlacement();
    tray = opening ? tool : null;
    // Set the tray first: selectTool can synchronously clear the world selection.
    callbacks.selectTool?.(tool);
    render();
  }

  callbacks.loadImages(['left', 'tree', 'engine']);
  for (const [tool, key, label] of dockTools) {
    const el = button(t(label), 'toy-dock-item', () => openTool(tool));
    el.setAttribute('aria-controls', 'toy-panel');
    el.appendChild(image(key));
    dock.appendChild(el);
    dockButtons.set(tool, el);
  }

  function selectionAction(label: string, cls: string, run: () => void, icon?: string) {
    const el = action(label, cls, run, icon);
    el.classList.add('toy-toolbar-button', 'toy-selection-action');
    el.dataset.action = cls;
    el.removeAttribute('title');
    const caption = el.querySelector('span')!;
    caption.className = 'toy-toolbar-label';
    caption.setAttribute('aria-hidden', 'true');
    const resetLabel = () => el.classList.remove('is-label-dismissed');
    el.addEventListener('pointerenter', resetLabel);
    el.addEventListener('focus', resetLabel);
    return el;
  }

  function trainActions(target: HTMLElement) {
    const floating = target !== panel;
    const control = floating ? selectionAction : action;
    target.append(
      control(t('playTrain'), 'toy-play', callbacks.toggleTrain, playIcon),
      control(
        t('followTrain'),
        floating ? 'toy-follow' : 'toy-follow toy-secondary',
        callbacks.toggleFollow,
        followIcon,
      ),
    );
  }

  function variantChoices(build: boolean) {
    callbacks.loadImages(TRACK_VARIANTS);
    return TRACK_VARIANTS.map((variant) => {
      const el = button(t(variant), 'toy-variant', () => {
        if (build) {
          buildVariant = variant;
          backPanel();
        } else callbacks.setVariant(variant);
      });
      el.dataset.variant = variant;
      const label = document.createElement('span');
      label.textContent = t(variant);
      el.append(image(variant), label);
      return el;
    });
  }

  function buildStylePicker() {
    panel.setAttribute('aria-label', t('chooseBuildStyle'));
    panel.appendChild(action(t('back'), 'toy-back toy-secondary', backPanel));
    const variants = document.createElement('div');
    variants.className = 'toy-variants';
    variants.append(...variantChoices(true));
    panel.appendChild(variants);
  }

  function renderSelectionBar(selected: NonNullable<UIState['selected']>) {
    const piece = t(selected.piece);
    const title = document.createElement('span');
    title.className = 'toy-selection-label';
    title.textContent = piece;
    const row = document.createElement('div');
    row.className = 'toy-selection-row';
    selectionBar.setAttribute('aria-label', t('selectedActions'));
    selectionBar.append(title, row);

    function trigger(
      view: keyof typeof selectionTriggers,
      label: string,
      focus: string,
      icon?: string,
    ) {
      const el = selectionAction(
        label,
        selectionTriggers[view],
        () => {
          if (view === panelView) return backPanel();
          if (view !== 'height' || callbacks.previewHeight()) showPanel(view, focus);
        },
        icon,
      );
      el.setAttribute('aria-controls', panel.id);
      el.setAttribute(
        'aria-expanded',
        String(view === panelView || (view === 'options' && panelView === 'print')),
      );
      row.appendChild(el);
      return el;
    }

    if (selected.heightAction)
      trigger(
        'height',
        t(selected.heightAction === 'Raise' ? 'raise' : 'lower'),
        '.toy-apply-height',
        rampsIcon,
      );
    if (selected.swaps?.length) trigger('swap', t('swapPiece'), '.toy-swap-choice', swapIcon);
    if (selected.feature === 'crossing' || selected.type === 'bus')
      row.appendChild(selectionAction(t('letBusCross'), 'toy-bus', callbacks.letBusCross, busIcon));
    if (selected.addRamps)
      row.appendChild(
        selectionAction(t('addRamps'), 'toy-add-ramps', callbacks.addRamps, rampsIcon),
      );
    if (selected.canRotate) {
      const label = t('rotatePiece', { piece: piece.toLowerCase() });
      const turn = selectionAction(label, 'toy-turn-selection', callbacks.rotate, turnIcon);
      setActionLabel(turn, label, t('turn'));
      row.appendChild(turn);
    }
    if (selected.type === 'track') {
      const variant = selected.variant ?? 'classic';
      callbacks.loadImages([variant]);
      const el = trigger(
        'style',
        t('styled', { variant: t(variant) }),
        '.toy-variant[aria-pressed="true"]',
      );
      el.prepend(image(variant));
    }
    if (selected.type === 'train') {
      if (selected.cargo)
        row.appendChild(selectionAction(t('loadMilk'), 'toy-milk', callbacks.toggleMilk, milkIcon));
      else trainActions(row);
    }

    const blocked = selected.removeBlocked;
    const remove = selectionAction(
      selected.type === 'track' ? t('removeTrack') : t('removePiece'),
      'toy-remove',
      () => {
        if (blocked) announce(blocked);
        else callbacks.removeSelection();
      },
      removeIcon,
    );
    if (blocked) {
      remove.setAttribute('aria-disabled', 'true');
      remove.setAttribute('aria-description', t(blocked));
      remove.querySelector('span')!.textContent = t(blocked);
    }
    row.appendChild(remove);
    trigger('options', t('pieceOptions'), 'button', optionsIcon);
    const close = selectionAction(t('closeSelection'), 'toy-selection-close', () =>
      closeTray(true),
    );
    const cross = document.createElement('b');
    cross.setAttribute('aria-hidden', 'true');
    cross.textContent = '×';
    close.prepend(cross);
    row.appendChild(close);
  }

  function renderSelection(selected: NonNullable<UIState['selected']>) {
    const piece = t(selected.piece);
    if (panelView === 'height') {
      panel.setAttribute('aria-label', t('heightPreview'));
      panel.append(
        action(t('cancel'), 'toy-secondary', backPanel),
        action(
          selected.heightAction === 'Raise' ? t('buildHill') : t('flattenHill'),
          'toy-apply-height',
          () => {
            callbacks.buildHeightPreview();
            returnToSelection('toy-height');
          },
          rampsIcon,
        ),
      );
      return;
    }

    if (panelView === 'swap') {
      panel.setAttribute('aria-label', t('chooseReplacement'));
      const choices = selected.swaps ?? [];
      const thumbnail = (choice: SwapChoice) =>
        choice === 'tunnel' ? choice : (selected.variant ?? 'classic') + '/' + choice;
      callbacks.loadImages(choices.map(thumbnail));
      for (const choice of choices) {
        const el = button(t(choice), 'toy-choice toy-swap-choice', () => {
          callbacks.swap(choice);
          returnToSelection('toy-swap');
        });
        const label = document.createElement('span');
        label.textContent = t(choice);
        el.append(image(thumbnail(choice)), label);
        panel.appendChild(el);
      }
      return;
    }

    if (panelView === 'style') {
      panel.setAttribute('aria-label', t('chooseStyle'));
      panel.append(...variantChoices(false));
      return;
    }
    if (panelView === 'print') {
      panel.setAttribute('aria-label', t('printPreview'));
      panel.appendChild(action(t('back'), 'toy-back toy-secondary', backPanel));
      const preview = document.createElement('img');
      preview.alt = '';
      const photo = callbacks.printPreview();
      if (photo) preview.src = photo;
      preview.className = 'toy-print-preview';
      const label = document.createElement('span');
      label.className = 'toy-print-label';
      label.textContent = piece;
      if (selected.type === 'track' && selected.feature !== 'tunnel')
        label.textContent += ` · ${t(selected.variant ?? 'classic')}`;
      panel.append(preview, label);
      panel.appendChild(action(t('downloadSTL'), 'toy-print-confirm', callbacks.downloadSTL));
      return;
    }

    panel.setAttribute('aria-label', t('selectedOptions'));
    if (selected.type === 'train' && selected.cargo) trainActions(panel);
    if (selected.moveTrain) {
      const move = action(t('putTrainHere'), 'toy-move-train', callbacks.moveTrain);
      move.prepend(image('engine'));
      panel.appendChild(move);
    }
    if (selected.feature)
      panel.appendChild(
        action(
          t(selected.feature === 'tunnel' ? 'removeTunnel' : 'removeCrossing'),
          'toy-remove-feature',
          () => {
            callbacks.removeFeature();
            returnToSelection('toy-options');
          },
          removeIcon,
        ),
      );
    panel.appendChild(
      action(t('print'), 'toy-print', () => showPanel('print', '.toy-print-confirm'), printIcon),
    );
  }

  function renderPanel() {
    const selected = state.selected;
    const key =
      tray === 'selection'
        ? JSON.stringify([
            tray,
            panelView,
            selected?.id,
            selected?.piece,
            selected?.feature,
            selected?.removeBlocked,
            selected?.heightAction,
            selected?.swaps,
            selected?.canRotate,
            selected?.addRamps,
            selected?.moveTrain,
            selected?.cargo,
            panelView === 'print' && selected?.cargo && state.loaded,
          ])
        : tray === 'cap'
          ? 'cap:' + capKey(activeCap!)
          : (tray ?? '') + ':' + panelView;
    if (key !== panelKey) {
      const focused = document.activeElement;
      const restoreFocus = panel.contains(focused);
      const oldAction =
        focused instanceof HTMLButtonElement && selectionBar.contains(focused)
          ? focused.dataset.action
          : undefined;
      const oldView = panel.dataset.view;
      const openingSelectionMenu = tray === 'selection' && panelView !== 'main';
      if (selectionMenuOpen && !openingSelectionMenu) callbacks.restoreSelectionView();
      selectionMenuOpen = openingSelectionMenu;
      panelKey = key;
      panel.replaceChildren();
      selectionBar.replaceChildren();
      fan.replaceChildren();
      capChoices.clear();
      selectionBar.hidden = tray !== 'selection' || !selected;
      panel.hidden = !tray || (tray === 'selection' && panelView === 'main');
      panel.dataset.view = panelView;
      panel.classList.toggle('is-cap', tray === 'cap');
      panel.classList.toggle('is-track-picker', tray === 'track' && panelView === 'main');
      panel.classList.toggle('is-scenery-picker', tray === 'scenery');
      panel.classList.toggle('is-train-controls', tray === 'train');
      panel.classList.toggle(
        'is-fan',
        tray === 'selection' && panelView !== 'main' && panelView !== 'print',
      );
      if (!tray) return;

      if (tray === 'track' && panelView === 'build-style') {
        buildStylePicker();
      } else if (tray === 'track' || tray === 'cap' || tray === 'scenery') {
        const selectedTool = tray;
        const choices =
          selectedTool === 'scenery'
            ? SCENERY_KINDS
            : selectedTool === 'cap'
              ? (latestCaps.find((item) => sameCap(item.cap, activeCap))?.kinds ??
                BASIC_TRACK_KINDS)
              : [...TRAY_TRACK_KINDS, ...TRACK_FEATURES];
        panel.setAttribute(
          'aria-label',
          selectedTool === 'cap'
            ? t('chooseEndPiece')
            : selectedTool === 'track'
              ? t('chooseTrack')
              : t('chooseScenery'),
        );
        const choiceImage = (choice: TrackKind | TrackFeature | SceneryKind) =>
          selectedTool !== 'scenery' && (TRACK_KINDS as readonly string[]).includes(choice)
            ? `${buildVariant}/${choice}`
            : choice;
        callbacks.loadImages(
          selectedTool === 'track'
            ? [...choices.map(choiceImage), buildVariant]
            : choices.map(choiceImage),
        );
        if (selectedTool === 'track') {
          const buildStyle = action(
            t('buildStyle', { variant: t(buildVariant) }),
            'toy-build-style toy-secondary',
            () => showPanel('build-style', '.toy-variant[aria-pressed="true"]'),
          );
          buildStyle.prepend(image(buildVariant));
          panel.appendChild(buildStyle);
        }
        for (const choice of choices) {
          const el = button(t(choice), 'toy-choice', () => {
            if (choice === 'tunnel' || choice === 'crossing') {
              tray = null;
              render();
              callbacks.addFeature(choice);
            } else if (selectedTool !== 'scenery') {
              const cap = selectedTool === 'cap' ? (activeCap ?? undefined) : undefined;
              if (callbacks.chooseTrack(choice as TrackKind, cap) === false) return;
              tray = null;
              activeCap = null;
              render();
              if (cap) dockButtons.get('track')?.focus();
            } else {
              tray = null;
              render();
              callbacks.addScenery(choice as SceneryKind);
            }
          });
          if (selectedTool === 'cap') {
            const preview = () => {
              if (activeCap) callbacks.previewTrack(choice as TrackKind, activeCap);
            };
            el.addEventListener('pointerenter', (event) => {
              if (event.pointerType !== 'touch') preview();
            });
            el.addEventListener('pointerdown', preview);
            el.addEventListener('focus', preview);
          }
          el.dataset.choice = choice;
          const label = document.createElement('span');
          label.textContent = t(choice);
          el.append(image(choiceImage(choice)), label);
          panel.appendChild(el);
          if (selectedTool === 'cap') capChoices.set(choice as TrackKind, el);
        }
        if (selectedTool === 'cap' && activeCap) {
          const cap = activeCap;
          const operation = callbacks.capHeightAction(cap);
          if (operation)
            panel.appendChild(
              action(
                t(operation === 'Raise' ? 'raiseEnd' : 'lowerEnd'),
                'toy-cap-height',
                () => callbacks.changeCapHeight(cap),
                rampsIcon,
              ),
            );
        }
      } else if (tray === 'train') {
        panel.setAttribute('aria-label', t('trainControls'));
        trainActions(panel);
        callbacks.loadImages(['engine', 'santa-sleigh']);
        const swapEngine = action(
          t('useSantaSleigh'),
          'toy-sleigh toy-secondary',
          callbacks.toggleSantaSleigh,
        );
        swapEngine.prepend(image('santa-sleigh'));
        panel.append(swapEngine);
        panel.append(
          action(t('useWagon'), 'toy-wagon toy-secondary', callbacks.toggleWagon),
          action(t('loadMilk'), 'toy-milk', callbacks.toggleMilk, milkIcon),
        );
      } else if (selected) {
        renderSelectionBar(selected);
        if (!panel.hidden) renderSelection(selected);
        if (oldAction) selectionBar.querySelector<HTMLButtonElement>('.' + oldAction)?.focus();
      }
      if (restoreFocus && panelView === oldView) {
        panel.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus();
      }
    }

    for (const el of panel.querySelectorAll<HTMLButtonElement>('.toy-variant')) {
      el.setAttribute(
        'aria-pressed',
        String(
          (panelView === 'build-style' ? buildVariant : (selected?.variant ?? 'classic')) ===
            el.dataset.variant,
        ),
      );
    }
    const style = selectionBar.querySelector<HTMLButtonElement>('.toy-style');
    if (style) {
      const variant = selected?.variant ?? 'classic';
      const img = style.querySelector('img')!;
      if (images[variant] && img.getAttribute('src') !== images[variant]) img.src = images[variant];
      setActionLabel(style, t('styled', { variant: t(variant) }));
    }
    const follow = root.querySelector<HTMLButtonElement>('.toy-follow');
    if (follow) {
      follow.setAttribute('aria-pressed', String(!!state.following));
    }
    const play = root.querySelector<HTMLButtonElement>('.toy-play');
    if (play) {
      const label = state.playing ? t('pauseTrain') : t('playTrain');
      setActionLabel(play, label);
      const icon = state.playing ? pauseIcon : playIcon;
      const img = play.querySelector('img')!;
      if (img.getAttribute('src') !== icon) img.src = icon;
    }
    const sleigh = panel.querySelector<HTMLButtonElement>('.toy-sleigh');
    if (sleigh) {
      const label = t(state.santaSleigh ? 'useLocomotive' : 'useSantaSleigh');
      setActionLabel(sleigh, label);
      const img = sleigh.querySelector('img')!;
      const key = state.santaSleigh ? 'engine' : 'santa-sleigh';
      if (images[key] && img.getAttribute('src') !== images[key]) img.src = images[key];
    }
    const wagon = panel.querySelector<HTMLButtonElement>('.toy-wagon');
    if (wagon) wagon.hidden = !!state.santaSleigh;
    if (wagon) {
      const label = state.wagon ? t('useCoach') : t('useWagon');
      setActionLabel(wagon, label);
    }
    const milk = root.querySelector<HTMLButtonElement>('.toy-milk');
    if (milk) {
      const label = state.loaded ? t('unloadMilk') : t('loadMilk');
      milk.hidden = !state.wagon || !!state.santaSleigh;
      setActionLabel(milk, label);
    }
    const bus = root.querySelector<HTMLButtonElement>('.toy-bus');
    if (bus) {
      const label =
        state.crossing === 'waiting'
          ? t('waitingForTrain')
          : state.crossing === 'moving'
            ? t('busCrossing')
            : t('letBusCross');
      bus.disabled = state.crossing !== 'ready';
      setActionLabel(bus, label);
    }
  }

  function render() {
    undo.disabled = state.canUndo === false;
    loopTrigger.hidden = !state.canCloseLoop;
    above.setAttribute('aria-pressed', String(!!state.above));
    cameraFollow.setAttribute('aria-pressed', String(!!state.following));
    cameraTrain.setAttribute('aria-pressed', String(!!state.trainView));
    cameraMenu.classList.toggle('is-following', !!state.following || !!state.trainView);
    for (const [tool, el] of dockButtons) el.setAttribute('aria-expanded', String(tray === tool));
    dock.hidden = !!placementKind || panelView === 'build-style';
    renderPanel();
    updateCaps();
    renderFan();
  }

  function cancelActiveLoop() {
    if (loopState === 'idle') return;
    setLoop('idle');
    callbacks.cancelLoop();
  }

  function setLoop(next: 'idle' | 'searching' | 'preview', count?: number) {
    loopState = next;
    loopCount = count;
    loopPanel.hidden = next === 'idle';
    loopTrigger.disabled = next !== 'idle';
    buildLoop.hidden = next !== 'preview';
    loopMessage.textContent =
      next === 'searching'
        ? t('findingLoop')
        : next === 'preview' && count !== undefined
          ? t(count === 1 ? 'oneLoopPiece' : 'loopPieceCount', { count })
          : '';
  }

  loopTrigger.addEventListener('click', () => {
    const cap = activeCap ?? undefined;
    tray = null;
    panelView = 'main';
    activeCap = null;
    render();
    callbacks.cancelPlacement();
    // The engine can inspect its current selection and clear its preview after choosing a route.
    callbacks.findLoop(cap);
  });
  buildLoop.addEventListener('click', () => callbacks.buildLoop());
  loopPanel.querySelector('.toy-cancel-loop')!.addEventListener('click', () => {
    cancelActiveLoop();
    loopTrigger.focus();
  });
  undo.addEventListener('click', () => {
    cancelActiveLoop();
    callbacks.undo();
  });
  function openCap(cap: Cap) {
    cancelActiveLoop();
    if (placementKind) return;
    if (tray === 'cap' && sameCap(activeCap, cap)) {
      closeTray();
      return;
    }
    if (tray === 'cap') callbacks.closeCap();
    callbacks.cancelPlacement();
    activeCap = cap;
    fanChoices = latestCaps.find((item) => sameCap(item.cap, cap))?.getFan?.() ?? [];
    tray = 'cap';
    panelView = 'main';
    const keyboard =
      document.activeElement?.matches(':focus-visible') &&
      document.activeElement === capButtons.get(capKey(cap));
    callbacks.openCap(cap);
    render();
    if (keyboard) {
      requestAnimationFrame(() => {
        const target =
          window.matchMedia('(max-width: 600px)').matches || !fanChoices.length ? panel : fan;
        target.querySelector<HTMLButtonElement>('button')?.focus();
      });
    }
  }

  function renderFan() {
    const fanMode =
      tray === 'cap' &&
      !!activeCap &&
      fanChoices.length > 0 &&
      !window.matchMedia('(max-width: 600px)').matches;
    fan.hidden = !fanMode;
    panel.classList.toggle('is-cap', fanMode);
    if (tray !== 'cap') return;
    panel.setAttribute('aria-label', fanMode ? t('endActions') : t('chooseEndPiece'));
    const focused = document.activeElement;
    for (const [kind, el] of capChoices) {
      const choice = fanChoices.find((item) => item.kind === kind);
      const destination = fanMode ? fan : panel;
      if (el.parentElement !== destination) destination.appendChild(el);
      el.classList.toggle('toy-fan-choice', fanMode);
      el.classList.toggle('toy-choice', !fanMode);
      el.style.left = fanMode && choice ? `${choice.x}px` : '';
      el.style.top = fanMode && choice ? `${choice.y}px` : '';
      const img = el.querySelector('img')!;
      // Keep the side profile of bridges and ramps upright so their height is easy to read.
      img.style.transform = choice && isGroundTrack(kind) ? `rotate(${choice.angle}deg)` : '';
    }
    if (
      focused instanceof HTMLButtonElement &&
      [...capChoices.values()].includes(focused) &&
      document.activeElement !== focused
    )
      focused.focus();
  }

  function updateCaps() {
    for (const [key, el] of capButtons) {
      const inactive = !!placementKind;
      el.setAttribute(
        'aria-expanded',
        String(!!activeCap && tray === 'cap' && key === capKey(activeCap)),
      );
      el.classList.toggle(
        'is-snap',
        snapCaps.some((cap) => capKey(cap) === key),
      );
      el.classList.toggle('is-placement', inactive);
      el.tabIndex = inactive ? -1 : 0;
      if (inactive) {
        el.setAttribute('aria-hidden', 'true');
        if (document.activeElement === el) el.blur();
      } else el.removeAttribute('aria-hidden');
    }
  }
  const onKey = (event: KeyboardEvent) => {
    if (container.hidden) return;
    if (event.key === 'Escape') {
      clearTouchLabel();
      for (const control of root.querySelectorAll('.toy-toolbar-button')) {
        if (control.matches(':hover, :focus-visible')) control.classList.add('is-label-dismissed');
      }
    }
    if (event.key === 'Escape' && !cameraPanel.hidden) {
      event.preventDefault();
      event.stopPropagation();
      setCameraOpen(false);
      cameraMenu.focus();
    } else if (event.key === 'Escape' && panelView !== 'main' && tray) {
      event.preventDefault();
      event.stopPropagation();
      backPanel();
    } else if (event.key === 'Escape' && loopState !== 'idle') {
      event.preventDefault();
      event.stopPropagation();
      cancelActiveLoop();
      loopTrigger.focus();
    } else if (event.key === 'Escape' && tray) {
      event.preventDefault();
      event.stopPropagation();
      closeTray(true);
    }
  };
  function capLabel({ route, end }: Cap) {
    if (route === 0) return t(end === 'exit' ? 'addAtEnd' : 'addAtStart');
    return t(end === 'exit' ? 'addAtRouteEnd' : 'addAtRouteStart', { route: route + 1 });
  }

  function localizePlacement() {
    placement.setAttribute(
      'aria-label',
      t(placementKind === 'track' ? 'trackPlacement' : 'sceneryPlacement'),
    );
    if (!placementKind) return;
    const piece = t(placementKind).toLowerCase();
    rotate.setAttribute('aria-label', t('rotatePiece', { piece }));
    place.setAttribute('aria-label', t('placePiece', { piece }));
  }

  function announce(key?: MessageKey, piece?: SceneryKind) {
    liveMessage = key ? { key, piece } : undefined;
    renderLiveMessage();
    live.classList.toggle('is-visible', !!key);
    clearTimeout(timer);
    if (key) timer = setTimeout(() => live.classList.remove('is-visible'), 3000);
  }

  function renderLiveMessage() {
    if (!liveMessage) {
      live.textContent = '';
      return;
    }
    const { key, piece } = liveMessage;
    live.textContent = t(key, piece ? { piece: t(piece).toLowerCase() } : undefined);
  }

  function localize() {
    toolbar.setAttribute('aria-label', t('playroomControls'));
    for (const [className, key] of Object.entries(toolbarLabels)) {
      const el = toolbar.querySelector<HTMLButtonElement>('.' + className)!;
      const label = t(key);
      el.setAttribute('aria-label', label);
      el.querySelector('span')!.textContent = label;
    }
    cameraPanel.setAttribute('aria-label', t('cameraActions'));
    for (const [action, label] of cameraActions) {
      const el = cameraPanel.querySelector<HTMLButtonElement>('.toy-camera-' + action)!;
      el.querySelector('span')!.textContent = t(label);
    }
    for (const [tool, , label] of dockTools) {
      const el = dockButtons.get(tool)!;
      el.setAttribute('aria-label', t(label));
      el.title = t(label);
    }
    const cancelPlacement = placement.querySelector<HTMLButtonElement>('.toy-cancel-placement')!;
    cancelPlacement.textContent = t('cancel');
    cancelPlacement.setAttribute('aria-label', t('cancelPlacement'));
    cancelPlacement.title = t('cancelPlacement');
    const cancelLoop = loopPanel.querySelector<HTMLButtonElement>('.toy-cancel-loop')!;
    cancelLoop.setAttribute('aria-label', t('cancelLoop'));
    cancelLoop.title = t('cancelLoop');
    rotate.textContent = t('turn');
    place.textContent = t('place');
    buildLoop.textContent = t('buildLoop');
    loopPanel.setAttribute('aria-label', t('loopHelper'));
    fan.setAttribute('aria-label', t('chooseEndPiece'));
    dock.setAttribute('aria-label', t('tools'));
    localizePlacement();
    for (const { cap } of latestCaps) {
      const el = capButtons.get(capKey(cap))!;
      const label = capLabel(cap);
      el.setAttribute('aria-label', label);
      el.title = label;
    }
    setLoop(loopState, loopCount);
    renderLiveMessage();
    panelKey = '';
    render();
  }

  const onResize = () => renderFan();
  window.addEventListener('resize', onResize);
  document.addEventListener('keydown', onKey);
  localize();

  return {
    get buildVariant(): Variant {
      return buildVariant;
    },
    setLoop,
    dismissCap() {
      if (tray === 'cap') closeTray();
    },
    setCaps(caps: CapProjection[]) {
      latestCaps = caps;
      const keys = new Set<string>();
      if (
        tray === 'cap' &&
        activeCap &&
        !caps.some((item) => sameCap(item.cap, activeCap) && item.visible)
      ) {
        closeTray();
      }
      fanChoices = caps.find((item) => sameCap(item.cap, activeCap))?.getFan?.() ?? [];
      for (const { cap, x, y, visible } of caps) {
        const key = capKey(cap);
        keys.add(key);
        let el = capButtons.get(key);
        if (!el) {
          el = button(capLabel(cap), 'toy-plus toy-disc', () => openCap(cap));
          el.innerHTML =
            '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 7v18M7 16h18"/></svg>';
          dock.parentElement!.before(el);
          capButtons.set(key, el);
        }
        el.hidden = !visible;
        el.style.left = `${x}px`;
        el.style.top = `${y}px`;
      }
      for (const [key, el] of capButtons) {
        if (!keys.has(key)) {
          el.remove();
          capButtons.delete(key);
        }
      }
      updateCaps();
      renderFan();
    },
    setPlacement(
      kind: SceneryKind | TrackFeature | 'track' | null,
      valid = false,
      { joins = [], canRotate = false }: { joins?: readonly Cap[]; canRotate?: boolean } = {},
    ) {
      placementKind = kind;
      snapCaps = joins;
      placement.hidden = !kind;
      dock.hidden = !!kind || panelView === 'build-style';
      localizePlacement();
      rotate.hidden = !canRotate;
      place.disabled = !valid;
      updateCaps();
    },
    setState(next: UIState) {
      const previous = state.selected;
      state = { ...state, ...next };
      if (next.selected) {
        const different =
          next.selected.id !== previous?.id || next.selected.piece !== previous.piece;
        if (tray !== 'selection' || different) panelView = 'main';
        tray = 'selection';
      } else if (next.selected === null && tray === 'selection') {
        const restoreFocus =
          panel.contains(document.activeElement) || selectionBar.contains(document.activeElement);
        tray = null;
        panelView = 'main';
        if (restoreFocus) container.querySelector('canvas')?.focus();
      }
      render();
    },
    localize,
    dismissSelectionMenu() {
      if (tray === 'selection' && panelView !== 'main') showPanel('main', '');
    },
    status: announce,
    dispose() {
      clearTimeout(timer);
      clearTouchLabel();
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', closeCameraOutside);
      window.removeEventListener('resize', onResize);
      root.remove();
    },
  };
}
