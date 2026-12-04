// Offline checks for reading Excel files into slides: the XML reader, number formats, colours, and the sample workbook read end
// to end (cells, sizes, merged ranges, charts, pictures, shapes, hidden sheets, a chart sheet). Also a file whose charts have
// no saved numbers, small hand-made workbooks for the less common parts, and files that are not workbooks at all.
// No browser. Run: node scripts/check-sheet.mts
import { readFileSync } from 'node:fs';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { applyTint, cellColor, formatColor, themeColor, DEFAULT_THEME } from '../src/sheet/color.ts';
import { formatColorFor, formatValue, sanitizeFormat, sectionFor } from '../src/sheet/numfmt.ts';
import { columnPixels, parseRange, parseRef, readWorkbook, splitSheetRef, WorkbookError } from '../src/sheet/read.ts';
import type { Cell, Deck, Drawing, Slide } from '../src/sheet/types.ts';
import { attr, parseXml, relId } from '../src/sheet/xml.ts';

let failed = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) failed++;
};
const throwsWith = (fn: () => unknown, re: RegExp): boolean => {
  try {
    fn();
    return false;
  } catch (e) {
    return e instanceof WorkbookError && re.test(e.message);
  }
};

// ---- the XML reader
const x = parseXml(`<?xml version="1.0"?><!-- a note --><root xmlns:r="urn:r" a="1 &amp; 2"><r:item r:id="rId7" id="plain"/><t xml:space="preserve">  a &lt;b&gt; &#x41;&#66; </t><![CDATA[<raw>]]><e/></root>`);
check('xml: elements, prefixes, entities, numeric references, CDATA and comments are read', x.local === 'root' && attr(x, 'a') === '1 & 2' && x.children[0].local === 'item' && x.children[1].text === '  a <b> AB ' && x.text === '<raw>');
check('xml: "id" finds the plain attribute, and relId finds the prefixed one, when both are there', attr(x.children[0], 'id') === 'plain' && relId(x.children[0]) === 'rId7');
check('xml: a tag that is not closed is an error, not a silent half-read', (() => {
  try {
    parseXml('<a><b></a>');
    return false;
  } catch {
    return true;
  }
})());

// ---- number formats, as Excel shows them
const fmt: [string, number | string, string][] = [
  ['$#,##0.0,,"M"', 12_400_000, '$12.4M'],
  ['0.0%', 0.41274, '41.3%'],
  ['#,##0', 1284, '1,284'],
  ['[Color10]▲ 0.0%" vs Q2";[Red]▼ 0.0%" vs Q2";0.0%" vs Q2"', 0.029, '▲ 2.9% vs Q2'],
  ['[Color10]▲ 0.0%" vs Q2";[Red]▼ 0.0%" vs Q2";0.0%" vs Q2"', -0.0027, '▼ 0.3% vs Q2'],
  ['#,##0;(#,##0)', -500, '(500)'],
  ['mmm yyyy', 46023, 'Jan 2026'],
  ['[$₹-4009] #,##0.00', 1234567.891, '₹ 1,234,567.89'],
  ['[>=1000000]0.0,,"M";[>=1000]0.0,"K";0', 4500, '4.5K'],
  ['General', 0.41273951612903226, '0.412739516'],
  ['General', 123456789012, '1.23457E+11'],
  ['@', 'text', 'text'],
  ['0.00', 'text', 'text'],
  ['this is [not a format', 3.5, '3.5'],
];
const bad = fmt.filter(([f, v, want]) => formatValue(f, v) !== want);
check('formats: currency in millions, percentages, coloured arrows, brackets, dates, rupees, conditions, General, text', bad.length === 0, bad.map(([f, v]) => `${f} ${v} -> ${formatValue(f, v)}`).join(' | '));
check('formats: symbols Excel accepts without quotes (▲) are made literal for the formatter, quoted text is left alone', sanitizeFormat('▲ 0.0%" ▼"') === '\\▲ 0.0%" ▼"');
check('formats: the section is picked by sign, and by [conditions] when there are some', sectionFor('a;b;c', 1) === 'a' && sectionFor('a;b;c', -1) === 'b' && sectionFor('a;b;c', 0) === 'c' && sectionFor('[<0]x;y', -2) === '[<0]x');
check('formats: the colour comes from the section used ([Color10] is green, [Red] red), and none when the section has none', formatColorFor('[Color10]0;[Red]-0;0', 2) === '#008000' && formatColorFor('[Color10]0;[Red]-0;0', -2) === '#FF0000' && formatColorFor('[Color10]0;[Red]-0;0', 0) === undefined);
check('formats: true and false read as Excel writes them', formatValue('General', true) === 'TRUE' && formatValue('General', false) === 'FALSE');

// ---- colours
check("colours: Excel's tint lightens and darkens (accent 1 at +40% and -25%, as Excel's palette shows them)", applyTint('#4472C4', 0.3999755851924192) === '#8FAADC' && applyTint('#4472C4', -0.249977111117893) === '#2F5597', `${applyTint('#4472C4', 0.3999755851924192)} ${applyTint('#4472C4', -0.249977111117893)}`);
check('colours: theme 0 is the background (lt1) and theme 1 the text (dk1), the other way round from the file', themeColor(DEFAULT_THEME, 0) === '#FFFFFF' && themeColor(DEFAULT_THEME, 1) === '#000000' && themeColor(DEFAULT_THEME, 4) === '#4472C4');
check('colours: [Color10] is the old palette\'s green, and an indexed 64 is "automatic"', formatColor('Color10') === '#008000' && cellColor(parseXml('<color indexed="64"/>'), DEFAULT_THEME) === undefined);

// ---- cell references and widths
check('refs: A1 references and ranges, with and without $', JSON.stringify(parseRef('$AB$12')) === '[11,27]' && JSON.stringify(parseRange('B2:P2')) === JSON.stringify({ r0: 1, c0: 1, r1: 1, c1: 15 }));
check("refs: sheet names in quotes, with an apostrophe doubled", JSON.stringify(splitSheetRef("='Q3 ''26'!$A$1:$B$2")) === JSON.stringify({ sheet: "Q3 '26", range: '$A$1:$B$2' }));
check('widths: Excel turns a stored width into pixels as Excel does (10.29 -> 72 px; 9.14, shown as 8.43, -> 64 px for Calibri 11)', columnPixels(10.28515625, 7) === 72 && columnPixels(9.140625, 7) === 64);

// ---- the sample workbook
const sampleBytes = new Uint8Array(readFileSync(new URL('../public/sample-dashboard.xlsx', import.meta.url)));
const deck = readWorkbook(sampleBytes);
const slide = (name: string): Slide => deck.slides.find((s) => s.name === name)!;
const cellAt = (s: Slide, ref: string): Cell | undefined => {
  const rc = parseRef(ref)!;
  return s.cells.find((c) => c.row === rc[0] && c.col === rc[1]);
};
check('sample: one slide per visible sheet, in the order of the tabs; the hidden sheet is left out and named', JSON.stringify(deck.slides.map((s) => s.name)) === JSON.stringify(['Dashboard', 'Regions', 'Monthly', 'Revenue trend']) && deck.skipped.length === 1 && deck.skipped[0].name === 'Lists' && /hidden/.test(deck.skipped[0].why));
const dash = slide('Dashboard');
check('sample: the KPI cards show what Excel shows ($12.4M, 41.3%, 1,284, 2.1%, $9,650)', ['B6', 'E6', 'H6', 'K6', 'N6'].map((r) => cellAt(dash, r)?.text).join(' ') === '$12.4M 41.3% 1,284 2.1% $9,650', ['B6', 'E6', 'H6', 'K6', 'N6'].map((r) => cellAt(dash, r)?.text).join(' '));
check('sample: a good change is green and a bad one red, from the number format (churn going down is good)', cellAt(dash, 'B7')?.text === '▲ 2.9% vs Q2' && cellAt(dash, 'B7')?.color === '#008000' && cellAt(dash, 'K7')?.text === '▼ 0.3% vs Q2' && cellAt(dash, 'K7')?.color === '#008000', `${cellAt(dash, 'K7')?.text} ${cellAt(dash, 'K7')?.color}`);
check("sample: an empty cell takes its fill from its column's style (the page grey round the dashboard)", dash.backgrounds[0][0] === '#F3F5F9' && dash.backgrounds[40][16] === '#F3F5F9');
check('sample: column widths and row heights in pixels (B is 72, A is 19; row 2 is 36 pt = 48 px)', dash.colX[1] === 19 && dash.colX[2] - dash.colX[1] === 72 && Math.abs(dash.rowY[2] - dash.rowY[1] - 48) < 0.01);
check('sample: merged ranges are read (the title across B2:P2, and three rows per KPI card)', dash.merges.some((m) => m.r0 === 1 && m.c0 === 1 && m.r1 === 1 && m.c1 === 15) && dash.merges.length === 17);
check('sample: the slide stops a little after the last thing on the sheet, without gridlines (the sheet hides them)', dash.width === dash.colX[dash.colX.length - 1] && dash.rowY.length - 1 === 44 && !dash.gridLines && !dash.truncated, `${dash.width} x ${dash.height}, ${dash.rowY.length - 1} rows`);
const kinds = (s: Slide): string => s.drawings.map((d) => d.kind).join(',');
check('sample: on the dashboard, four charts, the logo picture and the text box', kinds(dash) === 'picture,chart,chart,chart,chart,shape', kinds(dash));
const charts = dash.drawings.filter((d): d is Extract<Drawing, { kind: 'chart' }> => d.kind === 'chart');
check('sample: each chart is named by the heading above it, and its zoom area takes that heading in', JSON.stringify(charts.map((c) => c.label)) === JSON.stringify(['Revenue and margin by month', 'Revenue by region, Q3', 'Top products by revenue, Q3', 'New and returning customers']) && charts.every((c) => c.focus.y < c.rect.y && c.focus.y + c.focus.h === c.rect.y + c.rect.h));
const combo = charts[0].chart;
check('sample: the combination chart has revenue columns, a target line, and a margin line on a second axis on the right', combo.plots.map((p) => p.type).join(',') === 'bar,line,line' && combo.plots[2].series[0].name === 'Gross margin' && combo.axes.find((a) => a.id === combo.plots[2].valAx)?.pos === 'r' && combo.axes.find((a) => a.id === combo.plots[2].valAx)?.min === 0.3);
check('sample: chart numbers come from the numbers saved in the chart, and month labels use the axis format ("Jan")', combo.plots[0].series[0].values.join(',') === '3620000,3750000,4010000,3880000,4050000,4120000,4020000,4150000,4230000' && combo.plots[0].series[0].categories.slice(0, 3).join(',') === 'Jan,Feb,Mar');
const dough = charts[1].chart.plots[0];
check('sample: the doughnut keeps the colours set on its slices, its hole, and its percentage labels', dough.type === 'doughnut' && dough.holeSize === 55 && dough.series[0].points[0] === '#2F6FDE' && dough.series[0].points[4] === '#C8423B' && !!dough.series[0].labels?.percent);
const bars = charts[2].chart;
check('sample: the bar chart lies down, top to bottom (category axis reversed), takes its numbers from a hidden sheet, and labels its bars', bars.plots[0].dir === 'bar' && bars.axes.find((a) => a.kind === 'cat')?.reversed === true && bars.plots[0].series[0].categories[0] === 'Analytics Suite' && bars.plots[0].series[0].labels?.format === '$#,##0.0,,"M"');
check('sample: the stacked chart is stacked', charts[3].chart.plots[0].grouping === 'stacked' && charts[3].chart.plots[0].series.length === 2);
const logo = dash.drawings[0];
check('sample: the picture is a PNG, placed at column O of the title row', logo.kind === 'picture' && logo.image.type === 'image/png' && logo.rect.x > dash.colX[14] && logo.rect.y > dash.rowY[1] && logo.rect.y + logo.rect.h < dash.rowY[2] + 1);
const box = dash.drawings[5];
check('sample: the text box has its words, size, italic and centring', box.kind === 'shape' && box.text[0]?.text === 'Sample data: not real' && box.text[0].italic && box.text[0].size === 9 && box.text[0].align === 'ctr' && box.anchor === 'ctr');
const regions = slide('Regions');
check('sample: totals made by formulas show the results Excel saved, and data bars are said to be left out', cellAt(regions, 'C11')?.text === '$12,400,000' && cellAt(regions, 'E11')?.text === '-0.8%' && cellAt(regions, 'E11')?.color === '#FF0000' && regions.missing.some((m) => /conditional formatting/.test(m)));
const monthly = slide('Monthly');
check('sample: dates show in their format, and a sheet that shows gridlines keeps them', cellAt(monthly, 'A2')?.text === 'Jan 2026' && monthly.gridLines);
const trend = slide('Revenue trend');
check('sample: the chart sheet is one slide holding its chart, with its title', trend.kind === 'chartsheet' && trend.drawings.length === 1 && trend.drawings[0].kind === 'chart' && trend.drawings[0].chart.title?.text === 'Revenue against target, January to September 2026' && trend.drawings[0].chart.plots[0].type === 'area');

// ---- a chart without saved numbers: they come from the cells it points at
const files = unzipSync(sampleBytes);
const dec = new TextDecoder();
const noCache = { ...files };
for (const k of Object.keys(noCache)) {
  if (!k.startsWith('xl/charts/')) continue;
  noCache[k] = strToU8(dec.decode(noCache[k]).replace(/<c:numCache>.*?<\/c:numCache>/gs, '').replace(/<c:strCache>.*?<\/c:strCache>/gs, ''));
}
const stripped = readWorkbook(zipSync(noCache));
const c0 = (stripped.slides[0].drawings.find((d) => d.kind === 'chart') as Extract<Drawing, { kind: 'chart' }>).chart;
check('no saved numbers: the chart reads its numbers, month labels and series name from the cells instead', c0.plots[0].series[0].values.join(',') === combo.plots[0].series[0].values.join(',') && c0.plots[0].series[0].categories[0] === 'Jan' && c0.plots[0].series[0].name === 'Revenue', `${c0.plots[0].series[0].values.slice(0, 3)} ${c0.plots[0].series[0].categories.slice(0, 2)} ${c0.plots[0].series[0].name}`);

// ---- small hand-made workbooks for what the sample does not have
function book(sheetXml: string, extra: Record<string, string> = {}, sheetRels = ''): Uint8Array {
  const parts: Record<string, string> = {
    '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    'xl/workbook.xml': `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="One" sheetId="1" r:id="rId1"/><sheet name="Secret" sheetId="2" state="veryHidden" r:id="rId1"/></sheets><definedNames>${extra['names'] ?? ''}</definedNames></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="/xl/styles.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    'xl/styles.xml': `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="20"/><color theme="4" tint="-0.249977111117893"/><name val="Calibri"/></font></fonts><fills><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor theme="4" tint="0.7999816888943144"/></patternFill></fill></fills><borders><border/></borders><cellXfs><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/><xf numFmtId="10" fontId="1" fillId="2" borderId="0"><alignment horizontal="center" wrapText="1"/></xf></cellXfs></styleSheet>`,
    'xl/sharedStrings.xml': `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><r><t>Rich </t></r><r><rPr><b/></rPr><t>text</t></r><rPh><t>ignored</t></rPh></si></sst>`,
    'xl/worksheets/sheet1.xml': sheetXml,
  };
  for (const [k, v] of Object.entries(extra)) if (k !== 'names') parts[k] = v;
  if (sheetRels) parts['xl/worksheets/_rels/sheet1.xml.rels'] = sheetRels;
  return zipSync(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, strToU8(v)])));
}
const ws = (inner: string, before = ''): string => `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${before}<sheetData>${inner}</sheetData>`;
const small = readWorkbook(book(ws(`<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>inline</t></is></c><c r="C1" t="b"><v>1</v></c><c r="D1" t="e"><v>#DIV/0!</v></c><c r="E1" s="1"><v>0.256</v></c></row><row r="3" hidden="1"><c r="A3"><v>5</v></c></row>`, '<cols><col min="2" max="2" width="20" hidden="1" customWidth="1"/></cols>') + '</worksheet>'));
const s1 = small.slides[0];
check('hand-made: rich text is joined (phonetic runs left out), inline strings, TRUE, errors, and a built-in format (10: 0.00%)', s1 && ['A1', 'B1', 'C1', 'D1', 'E1'].map((r) => cellAt(s1, r)?.text).join('|') === 'Rich text|inline|TRUE|#DIV/0!|25.60%', s1 ? ['A1', 'B1', 'C1', 'D1', 'E1'].map((r) => cellAt(s1, r)?.text).join('|') : 'no slide');
check('hand-made: a very hidden sheet is left out like a hidden one', small.slides.length === 1 && small.skipped[0]?.name === 'Secret');
check('hand-made: a hidden column and a hidden row take no room; a column with no width set is 64 px, as in Excel', s1.colX[2] - s1.colX[1] === 0 && s1.rowY[3] - s1.rowY[2] === 0 && s1.colX[1] === 64);
check('hand-made: theme colours with tints for fills and fonts (accent 1 lightened 80%, and darkened 25%)', cellAt(s1, 'E1')?.style.fill === applyTint('#4472C4', 0.7999816888943144) && cellAt(s1, 'E1')?.style.font.color === '#2F5597' && cellAt(s1, 'E1')?.style.h === 'center' && cellAt(s1, 'E1')?.style.wrap === true);
const printed = readWorkbook(book(ws('<row r="1"><c r="A1"><v>1</v></c><c r="Z40"><v>2</v></c></row>') + '</worksheet>', { names: '<definedName name="_xlnm.Print_Area" localSheetId="0">One!$A$1:$C$5</definedName>' }));
check('hand-made: a print area, when the sheet has one, is the slide', printed.slides[0].colX.length - 1 === 3 && printed.slides[0].rowY.length - 1 === 5);
const big = readWorkbook(book(ws(Array.from({ length: 400 }, (_, i) => `<row r="${i + 1}"><c r="A${i + 1}"><v>${i}</v></c><c r="BZ${i + 1}"><v>1</v></c></row>`).join('')) + '</worksheet>'));
check('hand-made: a big data sheet is cut to fit a slide, and says so', big.slides[0].truncated && big.slides[0].rowY.length - 1 <= 300 && big.slides[0].colX.length - 1 <= 60);
const tableBook = readWorkbook(book(ws('<row r="1"><c r="A1" t="inlineStr"><is><t>Name</t></is></c><c r="B1" t="inlineStr"><is><t>Value</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>x</t></is></c><c r="B2"><v>1</v></c></row><row r="3"><c r="A3" t="inlineStr"><is><t>y</t></is></c><c r="B3"><v>2</v></c></row>') + '<tableParts count="1"><tablePart r:id="rId1"/></tableParts></worksheet>', { 'xl/tables/table1.xml': '<table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ref="A1:B3" headerRowCount="1"><tableStyleInfo name="TableStyleMedium2" showRowStripes="1"/></table>' }, '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="../tables/table1.xml"/></Relationships>'));
const tb = tableBook.slides[0];
check('hand-made: a table (Insert > Table) gets its style: accent-coloured header in white bold, banded rows', tb.backgrounds[0][0] === DEFAULT_THEME[4] && cellAt(tb, 'A1')?.style.font.bold === true && cellAt(tb, 'A1')?.style.font.color === '#FFFFFF' && tb.backgrounds[1][0] !== undefined && tb.backgrounds[2][0] === undefined, `${tb.backgrounds[0][0]} ${tb.backgrounds[1][0]} ${tb.backgrounds[2][0]}`);

// ---- files that are not workbooks
check('not a workbook: plain text is refused with a plain reason', throwsWith(() => readWorkbook(strToU8('hello')), /not an \.xlsx file/));
check('not a workbook: an old .xls (or a password-protected file) says to save it as .xlsx', throwsWith(() => readWorkbook(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])), /save it as \.xlsx/));
check('not a workbook: a zip without a workbook in it says so', throwsWith(() => readWorkbook(zipSync({ 'word/document.xml': strToU8('<w/>') })), /no workbook/));
check('not a workbook: a damaged zip is refused, not crashed on', throwsWith(() => readWorkbook(sampleBytes.slice(0, 4000)), /could not be opened|no workbook/));

const all: Deck[] = [deck, stripped, small, printed, big, tableBook];
check('nothing read says undefined or NaN anywhere', all.every((d) => !/undefined|NaN/.test(JSON.stringify(d.slides.map((s) => s.cells.map((c) => c.text))))));

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
