// A frozen copy of the bookmarklet as it was published before the mouse, the Open globe button and the Meet loader (commit f0bdeb6,
// 3 December 2026). People who dragged the bookmark then still have this code saved in their browser, and it loads whatever page is on
// the site now. The browser checks run it against the current build to see what those people would be shown. Do not edit it.

// The bookmarklet. It is small on purpose: it puts a transparent, full-window frame of the globe page over the current
// page, adds two small buttons, and takes them away again. Everything heavy (the camera, the hand tracking, the globe)
// runs inside that frame, on the globe page's own address, so the site you are on cannot stop it with its own script
// rules. The browser still asks about the camera for each site the bookmark is used on, because a frame's camera
// permission is tied to the page it is embedded in.
//
// The frame's colour scheme is set to "light" explicitly, here and in the globe page: "normal" would follow the page it
// is embedded in, and a page that declares a dark scheme would make the browser paint the frame opaque.
//
// The frame lets every click through to the page below. A site that forbids embedded pages stops it, and the bookmark
// says so. The two buttons it adds are on the page, outside the frame, because the frame cannot take clicks. Erasable TypeScript only, so it also runs under plain `node file.ts`.

const FRAME_ID = 'hand-globe-frame';
const TOP = '2147483647';

/** The bookmarklet as plain JavaScript, for `overlayUrl` (the address of the globe page). */
export function bookmarkletCode(overlayUrl: string): string {
  const lines = [
    '(function(){',
    `var ID='${FRAME_ID}';`,
    'var old=document.getElementById(ID);',
    'if(old){if(old.__close){old.__close()}else{old.remove()}return}',
    `var U=${JSON.stringify(overlayUrl)},O=new URL(U).origin;`,
    "var f=document.createElement('iframe');",
    "f.id=ID;f.title='Hand globe';f.allow='camera';f.src=U;",
    `f.style.cssText='position:fixed;left:0;top:0;width:100vw;height:100vh;border:0;background:transparent;color-scheme:light;z-index:${TOP};pointer-events:none';`,
    "var bar=document.createElement('div');",
    `bar.style.cssText='position:fixed;left:12px;bottom:12px;display:flex;gap:8px;z-index:${TOP}';`,
    "function btn(t,fn){var b=document.createElement('button');b.type='button';b.textContent=t;",
    "b.style.cssText='font:500 13px system-ui,sans-serif;height:32px;padding:0 12px;border:1px solid rgba(255,255,255,.4);border-radius:8px;background:rgba(12,16,20,.86);color:#fff;cursor:pointer';",
    'b.onclick=fn;return b}',
    "function post(c){try{f.contentWindow.postMessage({source:'hand-globe-host',cmd:c},O)}catch(e){}}",
    "function note(t){var n=document.createElement('div');n.textContent=t;",
    `n.style.cssText='position:fixed;left:50%;top:16px;transform:translateX(-50%);max-width:min(480px,90vw);padding:10px 14px;border-radius:8px;background:#ffb84d;color:#1c1405;font:600 14px/1.4 system-ui,sans-serif;z-index:${TOP}';`,
    'document.documentElement.appendChild(n);setTimeout(function(){n.remove()},6000)}',
    "function close(){window.removeEventListener('message',onMsg);document.removeEventListener('keydown',onKey,true);document.removeEventListener('securitypolicyviolation',onCsp,true);f.remove();bar.remove()}",
    "function onKey(e){if(e.key==='Escape')close()}",
    "function onMsg(e){if(e.source===f.contentWindow&&e.data&&e.data.source==='hand-globe'&&e.data.type==='close')close()}",
    "function onCsp(e){if(/frame|child/.test(e.effectiveDirective)){close();note('This site does not allow embedded pages, so the globe cannot open here.')}}",
    'f.__close=close;',
    "window.addEventListener('message',onMsg);document.addEventListener('keydown',onKey,true);document.addEventListener('securitypolicyviolation',onCsp,true);",
    "bar.appendChild(btn('How to use',function(){post('help')}));bar.appendChild(btn('Close globe',close));",
    'document.documentElement.appendChild(f);document.documentElement.appendChild(bar);',
    '})();',
  ];
  return lines.join('');
}

/** The bookmarklet as a `javascript:` address, ready to be a link's href or a bookmark's URL. */
export function bookmarkletHref(overlayUrl: string): string {
  return 'javascript:' + encodeURIComponent(bookmarkletCode(overlayUrl));
}
