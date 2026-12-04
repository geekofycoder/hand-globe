// The small panel the bookmark adds to Meet: whether it is working, a button to show the globe in your video, a box to pick a
// country by name, and the facts about the country in a form you can read. It is in a shadow root so Meet's styles do not touch
// it, and made with the DOM's own calls (no HTML strings) because Meet requires Trusted Types.

import type { FactCard } from '../globe/facts.ts';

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
}

export interface Panel {
  host: HTMLElement;
  update(info: PanelInfo): void;
  setOpen(open: boolean): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createPanel(actions: PanelActions, titles: string[]): Panel {
  const host = el('div');
  host.id = 'hand-globe-panel';
  const root = host.attachShadow({ mode: 'open' });
  const style = el('style', undefined, CSS);

  const statusText = el('span', 'status-text', 'Starting…');
  const head = el('button', 'head');
  head.type = 'button';
  head.setAttribute('aria-expanded', 'true');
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

  const foot = el('p', 'foot', 'Everyone in the call sees the globe. Your own preview in Meet is a mirror, so writing on it looks backwards.');
  const body = el('div', 'body');
  body.append(hint, main, pickRow, sizeRow, placeRow, spinRow, fact, foot);
  const card = el('section', 'panel');
  card.append(head, body);
  root.append(style, card);
  (document.body || document.documentElement).append(host);

  const setOpen = (open: boolean): void => {
    card.classList.toggle('closed', !open);
    head.setAttribute('aria-expanded', String(open));
  };
  head.addEventListener('click', () => setOpen(card.classList.contains('closed')));

  let shownFact: FactCard | null = null;
  return {
    host,
    setOpen,
    update(info) {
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
  .head { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; padding: 10px 12px; cursor: pointer; border-radius: 12px; }
  .head:hover { background: var(--surface-2); }
  .head:focus-visible, .main:focus-visible, .small:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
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
  @media (prefers-reduced-motion: reduce) { .main, .small { transition: none; } }
`;
