// A small XML reader for the parts of an Excel file. The browser's own DOMParser is not used: inside Google Meet it counts as
// writing HTML and is refused under Trusted Types, and the offline checks run under node, which has none. Excel's XML is
// simple (no DTDs, no entities beyond the five and numeric ones), so this is enough.
//
// Element and attribute names keep their prefixes ("c:ser", "r:id"). `local()` and the helpers below match on the part after
// the colon, because the same element can carry different prefixes in different files.

export interface XNode {
  /** The name as written, prefix included. */
  name: string;
  /** The name without its prefix. */
  local: string;
  attrs: Record<string, string>;
  children: XNode[];
  /** The text directly inside this element, joined (entities decoded). */
  text: string;
}

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

export function decodeEntities(s: string): string {
  if (s.indexOf('&') < 0) return s;
  return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e] ?? m;
  });
}

const localOf = (name: string): string => {
  const i = name.indexOf(':');
  return i < 0 ? name : name.slice(i + 1);
};

/** Reads a whole XML document and returns its root element. Throws on text that is not XML. */
export function parseXml(src: string): XNode {
  const root: XNode = { name: '#document', local: '#document', attrs: {}, children: [], text: '' };
  const stack: XNode[] = [root];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const lt = src.indexOf('<', i);
    if (lt < 0) {
      stack[stack.length - 1].text += decodeEntities(src.slice(i));
      break;
    }
    if (lt > i) stack[stack.length - 1].text += decodeEntities(src.slice(i, lt));
    const next = src.charCodeAt(lt + 1);
    if (next === 63 /* ? */) {
      const end = src.indexOf('?>', lt + 2);
      if (end < 0) throw new Error('XML: unterminated processing instruction');
      i = end + 2;
      continue;
    }
    if (next === 33 /* ! */) {
      if (src.startsWith('<!--', lt)) {
        const end = src.indexOf('-->', lt + 4);
        if (end < 0) throw new Error('XML: unterminated comment');
        i = end + 3;
      } else if (src.startsWith('<![CDATA[', lt)) {
        const end = src.indexOf(']]>', lt + 9);
        if (end < 0) throw new Error('XML: unterminated CDATA');
        stack[stack.length - 1].text += src.slice(lt + 9, end);
        i = end + 3;
      } else {
        // <!DOCTYPE ...>: skipped (Excel does not write one)
        const end = src.indexOf('>', lt + 2);
        if (end < 0) throw new Error('XML: unterminated declaration');
        i = end + 1;
      }
      continue;
    }
    if (next === 47 /* / */) {
      const end = src.indexOf('>', lt + 2);
      if (end < 0) throw new Error('XML: unterminated end tag');
      const name = src.slice(lt + 2, end).trim();
      const top = stack.pop();
      if (!top || top === root || top.name !== name) throw new Error(`XML: </${name}> does not close <${top?.name ?? ''}>`);
      i = end + 1;
      continue;
    }
    // a start tag: <name attr="v" ...> or <name .../>
    let j = lt + 1;
    while (j < n && !isSpace(src.charCodeAt(j)) && src[j] !== '>' && src[j] !== '/') j++;
    const name = src.slice(lt + 1, j);
    if (!name) throw new Error('XML: empty tag name');
    const node: XNode = { name, local: localOf(name), attrs: {}, children: [], text: '' };
    for (;;) {
      while (j < n && isSpace(src.charCodeAt(j))) j++;
      if (j >= n) throw new Error('XML: unterminated start tag');
      if (src[j] === '>') {
        j++;
        stack[stack.length - 1].children.push(node);
        stack.push(node);
        break;
      }
      if (src[j] === '/' && src[j + 1] === '>') {
        j += 2;
        stack[stack.length - 1].children.push(node);
        break;
      }
      const eq = src.indexOf('=', j);
      if (eq < 0) throw new Error('XML: attribute without a value');
      const key = src.slice(j, eq).trim();
      let q = eq + 1;
      while (q < n && isSpace(src.charCodeAt(q))) q++;
      const quote = src[q];
      if (quote !== '"' && quote !== "'") throw new Error('XML: unquoted attribute');
      const close = src.indexOf(quote, q + 1);
      if (close < 0) throw new Error('XML: unterminated attribute');
      node.attrs[key] = decodeEntities(src.slice(q + 1, close));
      j = close + 1;
    }
    i = j;
  }
  if (stack.length !== 1) throw new Error(`XML: <${stack[stack.length - 1].name}> is never closed`);
  const top = root.children[0];
  if (!top) throw new Error('XML: no root element');
  return top;
}

function isSpace(c: number): boolean {
  return c === 32 || c === 9 || c === 10 || c === 13;
}

/** An attribute by its name without prefix ("id" finds "r:id" when there is no plain "id"). */
export function attr(node: XNode | undefined | null, local: string): string | undefined {
  if (!node) return undefined;
  if (local in node.attrs) return node.attrs[local];
  for (const k in node.attrs) if (k.endsWith(':' + local)) return node.attrs[k];
  return undefined;
}

/** An attribute with a given prefix, exactly ("r:id"), or any prefix bound to the relationships namespace. */
export function relId(node: XNode | undefined | null, local = 'id'): string | undefined {
  if (!node) return undefined;
  for (const k in node.attrs) if (k.includes(':') && localOf(k) === local) return node.attrs[k];
  return undefined;
}

export function child(node: XNode | undefined | null, local: string): XNode | undefined {
  if (!node) return undefined;
  for (const c of node.children) if (c.local === local) return c;
  return undefined;
}

export function children(node: XNode | undefined | null, local: string): XNode[] {
  return node ? node.children.filter((c) => c.local === local) : [];
}

/** Follows a path of child names. */
export function path(node: XNode | undefined | null, ...locals: string[]): XNode | undefined {
  let cur: XNode | undefined = node ?? undefined;
  for (const l of locals) {
    cur = child(cur, l);
    if (!cur) return undefined;
  }
  return cur;
}

/** Every element below this one (depth first) with this name. */
export function descendants(node: XNode | undefined | null, local: string, out: XNode[] = []): XNode[] {
  if (!node) return out;
  for (const c of node.children) {
    if (c.local === local) out.push(c);
    descendants(c, local, out);
  }
  return out;
}

/** The `val` attribute of a child, as Excel's charts and styles write most settings. */
export function val(node: XNode | undefined | null, local: string): string | undefined {
  return attr(child(node, local), 'val');
}

/** A true/false setting written as val="1"/"0"/"true"/"false". An element with no val means true. */
export function flag(node: XNode | undefined | null, local: string, fallback = false): boolean {
  const c = child(node, local);
  if (!c) return fallback;
  const v = attr(c, 'val');
  return v === undefined ? true : v === '1' || v === 'true';
}

/**
 * Picks what to read from an mc:AlternateContent block: the Choice when it holds something this reader draws, otherwise the
 * Fallback (which Excel writes for readers that do not know the newer thing, such as a picture standing in for a slicer).
 */
export function unwrapAlternate(node: XNode, drawable: (n: XNode) => boolean): XNode[] {
  if (node.local !== 'AlternateContent') return [node];
  const choice = child(node, 'Choice');
  if (choice && choice.children.some(drawable)) return choice.children;
  const fallback = child(node, 'Fallback');
  return fallback ? fallback.children : choice ? choice.children : [];
}
