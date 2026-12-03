// Offline checks of the bookmarklet's text: that it is valid JavaScript, that it keeps the properties that make it work
// over other people's pages, and that it fits in a bookmark. The behaviour over real pages is checked in a browser.
// Run: npm test
const src = new URL('../src/', import.meta.url).href;
const { bookmarkletCode, bookmarkletHref } = await import(src + 'bookmarklet.ts');

let failed = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) failed++;
};

for (const url of ['https://example.github.io/hand-globe/overlay.html', 'http://localhost:4173/overlay.html', 'https://example.com/a b/overlay.html?x="y"&z=1']) {
  const code = bookmarkletCode(url);
  let parses = true;
  try {
    new Function(code);
  } catch {
    parses = false;
  }
  check(`valid JavaScript for ${url}`, parses);
  const href = bookmarkletHref(url);
  check(`  the address round-trips`, href.startsWith('javascript:') && decodeURIComponent(href.slice('javascript:'.length)) === code);
  check(`  it fits in a bookmark (under 4000 characters)`, href.length < 4000, `${href.length}`);
  check(`  it names the page's own address, exactly once`, code.split(JSON.stringify(url)).length === 2);
}

const code = bookmarkletCode('https://example.com/overlay.html');
check('the frame asks for the camera', code.includes("f.allow='camera'"));
check('clicks pass through the frame', code.includes('pointer-events:none'));
check('the frame has an explicit colour scheme, so a dark page cannot make it opaque', code.includes('color-scheme:light') && !code.includes('color-scheme:normal'));
check('it sits above the page', code.includes('z-index:2147483647'));
check('it adds a How to use button that asks the frame to show its instructions, and a Close button', code.includes("btn('How to use',function(){post('help')})") && code.includes("btn('Close globe',close)") && !code.includes('demo'));
check('it closes with Escape, and by clicking the bookmark again', code.includes("e.key==='Escape'") && code.includes('old.__close'));
check('it says so when a site forbids frames', code.includes('securitypolicyviolation') && code.includes('does not allow embedded pages'));
check('it uses no inline style markup, eval or innerHTML, which strict sites refuse', !/innerHTML|eval\(|setAttribute\('style'/.test(code));
check('it contains only plain ASCII', /^[\x20-\x7e]*$/.test(code));

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
