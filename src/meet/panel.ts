// The small panel the bookmark adds to Meet. Two tabs: Globe (a button to show the globe in your video, a box to pick a country
// by name, and the facts about the country in a form you can read) and Dashboard (an Excel file shown as slides, see
// deck-panel.ts). Under both, a small copy of the video everyone else sees, the right way round. It is in a shadow root so
// Meet's styles do not touch it, and made with the DOM's own calls (no HTML strings) because Meet requires Trusted Types.

import type { FactCard } from '../globe/facts.ts';
import { createDeckSection } from './deck-panel.ts';
import type { DeckActions } from './deck-panel.ts';
import type { DeckInfo } from './deck.ts';

export type Tab = 'globe' | 'dashboard';

export interface PanelActions {
  toggleGlobe(): void;
  pick(text: string): void;
  clear(): void;
  size(diameter: number): void;
  place(where: 'left' | 'centre' | 'right'): void;
  slowTurn(on: boolean): void;
}

export interface PanelInfo {
  state: 'busy' | 'warn' | 'live' | 'error';
  status: string;
  hint: string;
  open: boolean;
  size: number;
  slowTurn: boolean;
  fact: FactCard | null;
  deck: DeckInfo;
}

export interface Panel {
  host: HTMLElement;
  update(info: PanelInfo): void;
  setOpen(open: boolean): void;
  /** The small copy of the video others see. Draw on it a few times a second while the panel is open. */
  preview: HTMLCanvasElement;
  previewShown(): boolean;
  tab(): Tab;
  setTab(tab: Tab): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const POSITION_KEY = 'hand-globe:panel-position';
const OPEN_KEY = 'hand-globe:panel-open';
const TAB_KEY = 'hand-globe:panel-tab';
const PREVIEW_KEY = 'hand-globe:preview-open';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage blocked: the setting lasts until the page reloads
  }
}

export function createPanel(actions: PanelActions, titles: string[], deckActions: DeckActions): Panel {
  const host = el('div');
  host.id = 'hand-globe-panel';
  const root = host.attachShadow({ mode: 'open' });
  const style = el('style', undefined, CSS);

  const statusText = el('span', 'status-text', 'Starting…');
  const head = el('button', 'head');
  head.type = 'button';
  head.setAttribute('aria-expanded', 'true');
  head.title = 'Drag to move. Click to show or hide. Arrow keys move it too.';
  head.append(el('span', 'dot'), el('span', 'title', 'Hand globe'), statusText);

  const hint = el('p', 'hint');
  hint.hidden = true;
  const main = el('button', 'main', 'Show globe in my video');
  main.type = 'button';
  main.addEventListener('click', () => actions.toggleGlobe());

  const list = el('datalist');
  list.id = 'countries';
  list.append(...titles.map((t) => Object.assign(el('option'), { value: t })));
  const input = el('input');
  input.setAttribute('list', 'countries');
  input.placeholder = 'Type a country';
  input.autocomplete = 'off';
  input.setAttribute('aria-label', 'Country');
  const go = (): void => actions.pick(input.value);
  input.addEventListener('change', go);
  input.addEventListener('keydown', (e) => {
    e.stopPropagation(); // keys typed here are not Meet's shortcuts
    if (e.key === 'Enter') go();
  });
  input.addEventListener('keyup', (e) => e.stopPropagation());
  const pickRow = el('label', 'field');
  pickRow.append(el('span', undefined, 'Country'), input, list);

  const range = el('input');
  range.type = 'range';
  range.min = '0.25';
  range.max = '0.9';
  range.step = '0.01';
  range.setAttribute('aria-label', 'Size of the globe');
  range.addEventListener('input', () => actions.size(Number(range.value)));
  const sizeRow = el('label', 'field');
  sizeRow.append(el('span', undefined, 'Size'), range);

  const places = el('div', 'row');
  for (const [text, where] of [['Left', 'left'], ['Centre', 'centre'], ['Right', 'right']] as const) {
    const b = el('button', 'small', text);
    b.type = 'button';
    b.addEventListener('click', () => actions.place(where));
    places.append(b);
  }
  const placeRow = el('div', 'field');
  placeRow.append(el('span', undefined, 'Place'), places);

  const spin = el('input');
  spin.type = 'checkbox';
  spin.addEventListener('change', () => actions.slowTurn(spin.checked));
  const spinRow = el('label', 'check');
  spinRow.append(spin, el('span', undefined, 'Turn slowly'));

  const factTitle = el('h2');
  const factPlace = el('p', 'place');
  const factList = el('dl');
  const factText = el('p', 'text');
  const factSource = el('p', 'source');
  const clear = el('button', 'small', 'Clear');
  clear.type = 'button';
  clear.addEventListener('click', () => actions.clear());
  const fact = el('section', 'fact');
  fact.hidden = true;
  fact.append(factTitle, factPlace, factList, factText, factSource, clear);

  const globeBody = el('div', 'pane');
  globeBody.id = 'pane-globe';
  globeBody.setAttribute('role', 'tabpanel');
  globeBody.append(main, pickRow, sizeRow, placeRow, spinRow, fact);

  const deck = createDeckSection(deckActions);
  const deckBody = el('div', 'pane');
  deckBody.id = 'pane-dashboard';
  deckBody.setAttribute('role', 'tabpanel');
  deckBody.append(deck.section);

  // ---- the tabs
  const tabs = el('div', 'tabs');
  tabs.setAttribute('role', 'tablist');
  const tabButtons = new Map<Tab, HTMLButtonElement>();
  let current: Tab = read<Tab>(TAB_KEY, 'globe') === 'dashboard' ? 'dashboard' : 'globe';
  for (const [t, text] of [['globe', 'Globe'], ['dashboard', 'Dashboard']] as const) {
    const b = el('button', 'tab', text);
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-controls', `pane-${t}`);
    b.addEventListener('click', () => setTab(t));
    b.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      e.stopPropagation();
      const other: Tab = t === 'globe' ? 'dashboard' : 'globe';
      setTab(other);
      tabButtons.get(other)?.focus();
    });
    tabButtons.set(t, b);
    tabs.append(b);
  }
  function setTab(t: Tab): void {
    current = t;
    write(TAB_KEY, t);
    for (const [k, b] of tabButtons) {
      b.setAttribute('aria-selected', String(k === t));
      b.tabIndex = k === t ? 0 : -1;
    }
    globeBody.hidden = t !== 'globe';
    deckBody.hidden = t !== 'dashboard';
    foot.textContent = t === 'globe'
      ? 'Everyone in the call sees the globe. Your own preview in Meet is a mirror, so writing on it looks backwards.'
      : 'Hands: pinch with both hands together, then pull them apart, to open it. Hold up two fingers and move your hand to move it. To resize it, curl your middle, ring and little fingers on one hand, then spread your thumb and index finger apart (bigger) or bring them together (smaller). Swipe a flat open hand to your left for the next sheet, to your right for the previous one. While this tab is open, your hands do not reach the globe. Your own preview in Meet is a mirror; others see the writing the right way round.';
  }

  // ---- what others see: the video that is sent, not mirrored
  const preview = el('canvas', 'preview');
  preview.width = 256;
  preview.height = 144;
  preview.setAttribute('role', 'img');
  preview.setAttribute('aria-label', 'What others in the call see');
  const previewToggle = el('button', 'preview-label', 'What others see');
  previewToggle.type = 'button';
  let previewOpen = read(PREVIEW_KEY, true);
  const setPreview = (open: boolean): void => {
    previewOpen = open;
    preview.hidden = !open;
    previewToggle.setAttribute('aria-expanded', String(open));
    write(PREVIEW_KEY, open);
  };
  previewToggle.addEventListener('click', () => setPreview(!previewOpen));
  setPreview(previewOpen);
  const previewBlock = el('div', 'preview-block');
  previewBlock.hidden = true; // shown only while something is in the video
  previewBlock.append(previewToggle, preview);

  // The dashboard card can be dragged on the preview, and resized by scrolling on it. The preview is the sent video (not
  // mirrored), so the card moves the way the mouse does.
  let deckNow: DeckInfo | null = null;
  const overCard = (e: PointerEvent | WheelEvent): boolean => {
    const c = deckNow?.card;
    const f = deckNow?.frame;
    if (!deckNow?.visible || !c || !f) return false;
    const b = preview.getBoundingClientRect();
    const x = ((e.clientX - b.left) / b.width) * f.w;
    const y = ((e.clientY - b.top) / b.height) * f.h;
    return x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h;
  };
  let previewDrag: { id: number; x: number; y: number } | null = null;
  preview.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !overCard(e)) return;
    previewDrag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    preview.classList.add('dragging');
    try {
      preview.setPointerCapture(e.pointerId);
    } catch {
      // the pointer is already gone
    }
    e.preventDefault();
  });
  preview.addEventListener('pointermove', (e) => {
    if (!previewDrag || e.pointerId !== previewDrag.id) {
      preview.classList.toggle('over-card', overCard(e));
      return;
    }
    const b = preview.getBoundingClientRect();
    deckActions.dragBy((e.clientX - previewDrag.x) / b.width, (e.clientY - previewDrag.y) / b.height);
    previewDrag.x = e.clientX;
    previewDrag.y = e.clientY;
  });
  const endPreviewDrag = (e: PointerEvent): void => {
    if (previewDrag && e.pointerId === previewDrag.id) {
      previewDrag = null;
      preview.classList.remove('dragging');
    }
  };
  preview.addEventListener('pointerup', endPreviewDrag);
  preview.addEventListener('pointercancel', endPreviewDrag);
  preview.addEventListener(
    'wheel',
    (e) => {
      if (!overCard(e)) return;
      e.preventDefault();
      deckActions.resizeBy(Math.exp(-e.deltaY * 0.0025));
    },
    { passive: false },
  );

  const foot = el('p', 'foot');
  const body = el('div', 'body');
  body.append(tabs, hint, globeBody, deckBody, previewBlock, foot);
  const card = el('section', 'panel');
  card.append(head, body);
  root.append(style, card);
  (document.body || document.documentElement).append(host);
  setTab(current);

  // an .xlsx dropped anywhere on the panel opens on the Dashboard tab
  card.addEventListener('dragover', (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    card.classList.add('dropping');
  });
  card.addEventListener('dragleave', (e) => {
    if (!card.contains(e.relatedTarget as Node | null)) card.classList.remove('dropping');
  });
  card.addEventListener('drop', (e) => {
    card.classList.remove('dropping');
    const f = e.dataTransfer?.files?.[0];
    if (!f) return;
    e.preventDefault();
    setTab('dashboard');
    setOpen(true);
    deckActions.openFile(f);
  });

  const setOpen = (open: boolean): void => {
    card.classList.toggle('closed', !open);
    head.setAttribute('aria-expanded', String(open));
    write(OPEN_KEY, open);
    keepInView();
  };

  // ---- moving the panel: drag the title bar (or use the arrow keys on it). The spot is remembered, as in Gesture Reactions for Meet.
  const MARGIN = 8;
  function place(x: number, y: number, save = false): void {
    const maxX = Math.max(MARGIN, window.innerWidth - card.offsetWidth - MARGIN);
    const maxY = Math.max(MARGIN, window.innerHeight - card.offsetHeight - MARGIN);
    const left = Math.round(Math.min(Math.max(x, MARGIN), maxX));
    const top = Math.round(Math.min(Math.max(y, MARGIN), maxY));
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
    if (save) write(POSITION_KEY, { x: left, y: top });
  }
  function keepInView(): void {
    place(card.offsetLeft, card.offsetTop);
  }

  let drag: { id: number; dx: number; dy: number; x0: number; y0: number } | null = null;
  let dragged = false; // a press that moved the panel is not also a click
  head.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    drag = { id: e.pointerId, dx: e.clientX - card.offsetLeft, dy: e.clientY - card.offsetTop, x0: e.clientX, y0: e.clientY };
    dragged = false;
    // Take hold of the pointer at once, not after the first few pixels: a quick flick of the mouse can jump further in one step than
    // the title bar is tall, and would leave it before the panel had hold of the pointer.
    try {
      head.setPointerCapture(e.pointerId);
    } catch {
      // the pointer is already gone
    }
  });
  head.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!dragged) {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 4) return; // still a click
      dragged = true;
      card.classList.add('dragging');
    }
    place(e.clientX - drag.dx, e.clientY - drag.dy);
  });
  const endDrag = (e: PointerEvent): void => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    card.classList.remove('dragging');
    if (dragged) place(card.offsetLeft, card.offsetTop, true);
  };
  head.addEventListener('pointerup', endDrag);
  head.addEventListener('pointercancel', endDrag);
  head.addEventListener('click', (e) => {
    if (dragged) {
      dragged = false;
      e.preventDefault();
      return;
    }
    setOpen(card.classList.contains('closed'));
  });
  head.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 60 : 16;
    const move = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, [number, number]>)[e.key];
    if (!move) return;
    e.preventDefault();
    e.stopPropagation(); // arrow keys pressed here are not Meet's shortcuts
    place(card.offsetLeft + move[0], card.offsetTop + move[1], true);
  });
  window.addEventListener('resize', keepInView);
  // The panel grows when a country's facts appear; pull it back into view if that pushes it off the window.
  new ResizeObserver(() => keepInView()).observe(card);

  setOpen(read(OPEN_KEY, true));
  const saved = read<{ x: number; y: number } | null>(POSITION_KEY, null);
  if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) place(saved.x, saved.y);

  let shownFact: FactCard | null = null;
  return {
    host,
    setOpen,
    preview,
    previewShown: () => !card.classList.contains('closed') && !previewBlock.hidden && previewOpen,
    tab: () => current,
    setTab,
    update(info) {
      deck.update(info.deck);
      deckNow = info.deck;
      preview.title = info.deck.visible ? 'Drag the dashboard here to move it. Scroll on it to resize it.' : '';
      previewBlock.hidden = !(info.open || info.deck.visible);
      card.dataset.state = info.state;
      statusText.textContent = info.status;
      hint.hidden = !info.hint;
      hint.textContent = info.hint;
      main.textContent = info.open ? 'Hide globe' : 'Show globe in my video';
      main.setAttribute('aria-pressed', String(info.open));
      if (document.activeElement !== range && root.activeElement !== range) range.value = String(info.size);
      spin.checked = info.slowTurn;
      if (info.fact !== shownFact) {
        shownFact = info.fact;
        fact.hidden = !info.fact;
        if (info.fact) {
          factTitle.textContent = info.fact.title;
          factPlace.textContent = info.fact.place;
          factList.replaceChildren(...info.fact.stats.flatMap((s) => [el('dt', undefined, s.label), el('dd', undefined, s.value)]));
          factText.textContent = info.fact.text;
          factSource.textContent = info.fact.source;
        }
      }
    },
  };
}

const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; }
  .panel { --surface: #1f1e25; --surface-2: #2a2932; --ink: #ecebf2; --muted: #b3afc1; --line: #3a3843; --accent: #46c2b4; --ok: #6fd3a0; --warn: #f2c467; --danger: #ff9b8f;
    position: fixed; top: 16px; left: 16px; z-index: 2147483646; width: 288px; max-height: calc(100vh - 32px); overflow: auto;
    color: var(--ink); background: var(--surface); border: 1px solid var(--line); border-radius: 12px;
    box-shadow: 0 8px 28px rgba(0,0,0,.45), 0 1px 3px rgba(0,0,0,.4); font: 13px/1.45 "Google Sans", Roboto, system-ui, sans-serif; text-align: left; }
  .panel.closed .body { display: none; }
  button { font: inherit; color: inherit; }
  .head { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; padding: 10px 12px; cursor: grab; touch-action: none; user-select: none; border-radius: 12px; }
  .panel.dragging { box-shadow: 0 16px 40px rgba(0,0,0,.55), 0 2px 6px rgba(0,0,0,.4); }
  .panel.dragging .head { cursor: grabbing; }
  .head:hover { background: var(--surface-2); }
  .head:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .main:focus-visible, .small:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: #8d889c; }
  .panel[data-state="live"] .dot { background: var(--ok); }
  .panel[data-state="busy"] .dot, .panel[data-state="warn"] .dot { background: var(--warn); }
  .panel[data-state="error"] .dot { background: var(--danger); }
  .title { font-weight: 600; font-size: 13.5px; }
  .status-text { margin-left: auto; color: var(--muted); font-size: 12px; text-align: right; }
  .body { display: grid; gap: 10px; padding: 0 12px 12px; }
  .hint { margin: 0; padding: 8px 10px; border-radius: 8px; background: #3a3020; color: var(--warn); font-size: 12px; }
  .main { padding: 9px 12px; border: 0; border-radius: 8px; background: var(--accent); color: #06201d; font-weight: 600; cursor: pointer; }
  .main:active, .small:active { transform: scale(.97); }
  .field { display: grid; grid-template-columns: 54px 1fr; align-items: center; gap: 8px; }
  .field > span, .check span { color: var(--muted); font-size: 12px; }
  input[type="text"], input:not([type]) { width: 100%; padding: 7px 9px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface-2); color: var(--ink); font: inherit; }
  input[type="range"] { width: 100%; accent-color: var(--accent); }
  .row { display: flex; gap: 6px; }
  .small { padding: 5px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface-2); cursor: pointer; }
  .small:hover { border-color: var(--accent); }
  .check { display: flex; align-items: center; gap: 8px; }
  .fact { padding: 10px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface-2); }
  .fact h2 { margin: 0; font-size: 16px; line-height: 1.25; }
  .fact .place { margin: 2px 0 8px; color: var(--muted); font-size: 12px; }
  .fact dl { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 0 0 8px; padding-top: 8px; border-top: 1px solid var(--line); }
  .fact dt { color: var(--muted); font-size: 12px; }
  .fact dd { margin: 0; text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
  .fact .text { margin: 0 0 8px; }
  .fact .source { margin: 0 0 8px; color: var(--muted); font-size: 11px; }
  .foot { margin: 0; color: var(--muted); font-size: 11.5px; }
  [hidden] { display: none !important; }
  .panel.dropping { outline: 2px dashed var(--accent); outline-offset: -4px; }
  .tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; padding: 3px; border-radius: 9px; background: var(--surface-2); }
  .tab { all: unset; box-sizing: border-box; text-align: center; padding: 6px 8px; border-radius: 7px; color: var(--muted); font-size: 12.5px; font-weight: 600; cursor: pointer; }
  .tab:hover { color: var(--ink); }
  .tab[aria-selected="true"] { background: var(--surface); color: var(--ink); box-shadow: 0 1px 2px rgba(0,0,0,.35); }
  .tab:focus-visible, .chip:focus-visible, .link:focus-visible, .thumb:focus-visible, .nav-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .pane { display: grid; gap: 10px; }
  .deck, .ready { display: grid; gap: 10px; }
  .drop { display: grid; gap: 8px; padding: 14px 12px; border: 1.5px dashed var(--line); border-radius: 10px; text-align: center; }
  .drop .row { justify-content: center; }
  .drop-title { margin: 0; font-weight: 600; }
  .drop-text { margin: 0; color: var(--muted); font-size: 12px; }
  .hint.busy { background: var(--surface-2); color: var(--muted); }
  .file-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .file-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
  .link { all: unset; cursor: pointer; color: var(--accent); font-size: 12px; border-radius: 4px; }
  .link:hover { text-decoration: underline; }
  .nav { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 6px; }
  .nav-btn { min-width: 32px; font-size: 16px; line-height: 1; padding: 4px 8px; }
  .nav-btn:disabled { opacity: .4; cursor: default; }
  .slide-name { text-align: center; font-size: 12.5px; font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .thumb-box { display: flex; justify-content: center; padding: 6px; border-radius: 10px; background: var(--surface-2); }
  .thumb { display: block; border-radius: 4px; cursor: grab; touch-action: none; }
  .thumb:active { cursor: grabbing; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { padding: 4px 9px; border: 1px solid var(--line); border-radius: 999px; background: transparent; font-size: 12px; cursor: pointer; max-width: calc(50% - 3px); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sliders { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .stack { display: grid; gap: 2px; }
  .stack > span { color: var(--muted); font-size: 12px; }
  .file-row { font-size: 12px; color: var(--muted); }
  .file-row .file-name { font-weight: 400; }
  .chip:hover { border-color: var(--accent); }
  .chip.on, .small.on { border-color: var(--accent); background: #1d3b38; color: #c9f1ec; }
  .chip:active { transform: scale(.97); }
  .note { margin: 0; color: var(--muted); font-size: 11.5px; }
  .preview-block { display: grid; gap: 4px; }
  .preview-label { all: unset; cursor: pointer; color: var(--muted); font-size: 12px; border-radius: 4px; }
  .preview-label::after { content: ' ▾'; }
  .preview-label[aria-expanded="false"]::after { content: ' ▸'; }
  .preview-label:hover { color: var(--ink); }
  .preview-label:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .preview { display: block; width: 100%; aspect-ratio: 16 / 9; height: auto; border-radius: 8px; background: #111; touch-action: none; }
  .preview.over-card { cursor: grab; }
  .preview.dragging { cursor: grabbing; }
  @media (prefers-reduced-motion: reduce) { .main, .small, .chip { transition: none; } .main:active, .small:active, .chip:active { transform: none; } }
`;
