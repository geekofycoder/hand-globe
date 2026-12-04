// Numbers as Excel shows them, using SheetJS's formatter (ssf), plus the two things it leaves out: the colour a format gives
// ([Red], [Color10]) and symbols written without quotes (Excel accepts "▲ 0.0%", ssf does not).

import SSF from 'ssf';
import { formatColor } from './color.ts';

/** Built-in format codes Excel does not write into the file. */
const BUILTIN: Record<number, string> = {
  0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??',
  14: 'm/d/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss',
  22: 'm/d/yyyy h:mm', 37: '#,##0 ;(#,##0)', 38: '#,##0 ;[Red](#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;[Red](#,##0.00)',
  45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mmss.0', 48: '##0.0E+0', 49: '@',
};

export function builtinFormat(id: number): string {
  return BUILTIN[id] ?? 'General';
}

/** Characters ssf understands in a format code outside quotes. Anything else is made literal with a backslash. */
const KNOWN = /[0#?.,%Ee+\-/():$ !^&'~{}<>=*_@;\\"[\]hHmMsSdDyYaApPbBgGnNtTuU\d]/;

/** Quotes symbols that Excel accepts bare but ssf rejects. Leaves quoted text, [brackets] and \escapes alone. */
export function sanitizeFormat(fmt: string): string {
  let out = '';
  for (let i = 0; i < fmt.length; i++) {
    const ch = fmt[i];
    if (ch === '"') {
      const end = fmt.indexOf('"', i + 1);
      const stop = end < 0 ? fmt.length : end + 1;
      out += fmt.slice(i, stop);
      i = stop - 1;
    } else if (ch === '[') {
      const end = fmt.indexOf(']', i + 1);
      const stop = end < 0 ? fmt.length : end + 1;
      out += fmt.slice(i, stop);
      i = stop - 1;
    } else if (ch === '\\' || ch === '_' || ch === '*') {
      out += fmt.slice(i, i + 2); // the next character is literal (or a width/fill character)
      i++;
    } else if (KNOWN.test(ch)) {
      out += ch;
    } else {
      out += '\\' + ch;
    }
  }
  return out;
}

/** Splits a format into its sections at semicolons that are not quoted, bracketed or escaped. */
export function sections(fmt: string): string[] {
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < fmt.length; i++) {
    const ch = fmt[i];
    if (ch === '"' || ch === '[') {
      const end = fmt.indexOf(ch === '"' ? '"' : ']', i + 1);
      const stop = end < 0 ? fmt.length : end + 1;
      cur += fmt.slice(i, stop);
      i = stop - 1;
    } else if (ch === '\\' || ch === '_' || ch === '*') {
      cur += fmt.slice(i, i + 2);
      i++;
    } else if (ch === ';') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

/** The section of a format Excel uses for a number, following Excel's rules (conditions, else positive/negative/zero). */
export function sectionFor(fmt: string, value: number): string {
  const s = sections(fmt);
  const cond = (sec: string): ((v: number) => boolean) | null => {
    const m = /\[(<=|>=|<>|<|>|=)\s*(-?[\d.]+)\]/.exec(sec);
    if (!m) return null;
    const x = Number(m[2]);
    return { '<': (v: number) => v < x, '>': (v: number) => v > x, '=': (v: number) => v === x, '<=': (v: number) => v <= x, '>=': (v: number) => v >= x, '<>': (v: number) => v !== x }[m[1]] ?? null;
  };
  const c0 = cond(s[0] ?? '');
  const c1 = cond(s[1] ?? '');
  if (c0 || c1) {
    if (c0 && c0(value)) return s[0];
    if (c1 && c1(value)) return s[1] ?? s[0];
    return s[2] ?? s[1] ?? s[0];
  }
  if (s.length === 1) return s[0];
  if (value > 0 || (value === 0 && s.length === 2)) return s[0];
  if (value < 0) return s[1];
  return s[2] ?? s[0];
}

/** The colour a format gives to a number, if any. */
export function formatColorFor(fmt: string, value: number | string): string | undefined {
  const sec = typeof value === 'number' ? sectionFor(fmt, value) : (sections(fmt)[3] ?? '');
  const m = /\[(Black|White|Red|Green|Blue|Yellow|Magenta|Cyan|Color\s*\d+)\]/i.exec(sec);
  return m ? formatColor(m[1]) : undefined;
}

export function isDateFormat(fmt: string): boolean {
  try {
    return SSF.is_date(sanitizeFormat(fmt));
  } catch {
    return false;
  }
}

/** Excel's "General": up to about 11 characters, switching to scientific notation for very large or small numbers. */
function general(v: number): string {
  try {
    return SSF.format('General', v);
  } catch {
    return String(v);
  }
}

/** A value shown as Excel shows it with this format code. Never throws: an unreadable format falls back to General. */
export function formatValue(fmt: string, value: number | string | boolean, date1904 = false): string {
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'string') {
    const text = sections(fmt)[3];
    if (text === undefined || !text.includes('@')) return value;
    try {
      return SSF.format(sanitizeFormat(fmt), value);
    } catch {
      return value;
    }
  }
  if (!Number.isFinite(value)) return '#NUM!';
  if (!fmt || fmt === 'General') return general(value);
  try {
    return SSF.format(sanitizeFormat(fmt), value, { date1904 });
  } catch {
    return general(value);
  }
}
