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
  check(`  it fits in a bookmark (under 8000 characters, far below what browsers accept)`, href.length < 8000, `${href.length}`);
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
check('a button pressed before the frame has loaded is kept, and sent when the frame says it is ready', code.includes('q.push(c)') && code.includes('while(q.length)post(q.shift())') && code.indexOf('var ready=0,q=[]') < code.indexOf('function post'));
check('it hands the mouse to the frame only over the globe: it listens for the mouse, is told where the globe is, and is told when the mouse leaves', code.includes("'pointermove'") && code.includes("d.type==='zone'") && code.includes("d.type==='release'") && code.includes("pointerEvents='auto'") && code.includes("pointer-events:none"));
check('it only believes messages from its own frame and its own address', code.includes('e.source!==f.contentWindow') && code.includes('e.origin!==O'));
check('Escape goes to the frame first, so a country is put away before the globe is closed', code.includes("post('escape')"));
check('it has buttons to open or hide the globe, and to show the camera view', code.includes("btn('Open globe'") && code.includes("btn('Camera view'") && code.includes("post('toggle')") && code.includes("post('camera')"));
check('on Meet it downloads meet.js as text, runs it from a blob: address through a Trusted Types policy, and only on Meet', code.includes('"meet.google.com"') && code.includes("'meet.js'") && code.includes('URL.createObjectURL') && code.includes('trustedTypes.createPolicy') && code.includes('createScriptURL') && code.indexOf('meet.google.com') < code.indexOf("f.allow='camera'"));
check("it answers the frame's ready with hello, so the frame can tell an old bookmark from a new one", code.includes("d.type==='ready'") && code.includes("post('hello')"));
check("a Trusted Types policy that Meet refuses is reported as Meet's security settings, not as the network", code.includes('would not let it run') && /try\{if\(window\.trustedTypes\)/.test(code));
check('and a second click on Meet brings the panel back instead of loading it again', code.includes('window.__handGlobe.show()'));
check('the scripted-hands switch is off in the real bookmark, and on only when asked for', !code.includes("dataset.test") && bookmarkletCode('https://example.com/overlay.html', { test: true }).includes("s.dataset.test='1'"));
check('the host list can be changed for the browser checks, and then Meet is not special', bookmarkletCode('https://example.com/overlay.html', { meetHosts: ['x.test'] }).includes('["x.test"]') && !bookmarkletCode('https://example.com/overlay.html', { meetHosts: ['x.test'] }).includes('meet.google.com'));
check('it uses no inline style markup, eval or innerHTML, which strict sites refuse', !/innerHTML|eval\(|setAttribute\('style'/.test(code));
check('it contains only plain ASCII', /^[\x20-\x7e]*$/.test(code));

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
