// The bookmarklet. It is small on purpose: it puts a transparent, full-window frame of the globe page over the current
// page, adds a few small buttons, and takes them away again. Everything heavy (the camera, the hand tracking, the globe)
// runs inside that frame, on the globe page's own address, so the site you are on cannot stop it with its own script
// rules. The browser still asks about the camera for each site the bookmark is used on, because a frame's camera
// permission is tied to the page it is embedded in.
//
// The frame's colour scheme is set to "light" explicitly, here and in the globe page: "normal" would follow the page it
// is embedded in, and a page that declares a dark scheme would make the browser paint the frame opaque.
//
// The frame lets every click through to the page below, except over the globe itself. The frame says where the globe is
// (and the card about a country, or the whole window in camera view); while the mouse is over one of those places this
// code turns the frame's own mouse handling on, so the globe can be dragged and clicked, and the frame says when the
// mouse has left, which turns it off again. Anywhere else the page below gets the mouse as if the frame were not there.
// On Google Meet it does something else, because there the globe goes into your own video rather than over the page: it
// downloads meet.js from the same site as text and runs it from a blob: address, through a Trusted Types policy, which is
// what Meet's rules allow. See meet/main.ts. A site that forbids embedded pages stops all this, and the bookmark says so. The buttons it adds are on the page,
// outside the frame, because the frame cannot take clicks away from the globe. The frame announces itself (`ready`) and this
// code answers (`hello`); a frame that hears no answer knows it was opened by an older bookmark, which has no mouse hand-off and
// no buttons for it, and says so. That matters because a bookmark is saved in the person's browser and loads the page from the site. Erasable TypeScript only, so it also runs
// under plain `node file.ts`.

const FRAME_ID = 'hand-globe-frame';
const TOP = '2147483647';

export interface BookmarkletOptions {
  /** The hostnames where the globe goes into the video instead of over the page. Only the browser checks change it. */
  meetHosts?: string[];
  /** Lets the browser checks feed scripted hands to the Meet script. The real bookmark never sets it. */
  test?: boolean;
}

/** The bookmarklet as plain JavaScript, for `overlayUrl` (the address of the globe page). */
export function bookmarkletCode(overlayUrl: string, options: BookmarkletOptions = {}): string {
  const hosts = options.meetHosts ?? ['meet.google.com'];
  const lines = [
    '(function(){',
    `var ID='${FRAME_ID}';`,
    `var U=${JSON.stringify(overlayUrl)};`,
    // On Meet: run the Meet script in the page. The first click starts it; a click after that brings its panel back.
    `if(${JSON.stringify(hosts)}.indexOf(location.hostname)>=0){`,
    "if(window.__handGlobe){window.__handGlobe.show();return}",
    "var B=new URL('./',U).href;",
    "fetch(B+'meet.js').then(function(r){if(!r.ok)throw Error('HTTP '+r.status);return r.text()}).then(function(t){",
    "var u=URL.createObjectURL(new Blob([t],{type:'text/javascript'}));",
    "try{if(window.trustedTypes)u=trustedTypes.createPolicy('hand-globe-loader',{createScriptURL:function(x){return x}}).createScriptURL(u)}catch(e){alert(\"Hand globe downloaded, but Meet's security settings would not let it run.\");return}",
    `var s=document.createElement('script');s.dataset.base=B;${options.test ? "s.dataset.test='1';" : ''}s.src=u;`,
    "s.onerror=function(){alert(\"Hand globe downloaded, but Meet's security settings stopped it from running.\")};",
    "document.head.appendChild(s)}).catch(function(e){alert('Hand globe could not start ('+e.message+'). Your network may block '+B)});return}",
    'var old=document.getElementById(ID);',
    'if(old){if(old.__close){old.__close()}else{old.remove()}return}',
    'var O=new URL(U).origin;',
    "var f=document.createElement('iframe');",
    "f.id=ID;f.title='Hand globe';f.allow='camera';f.src=U;",
    `f.style.cssText='position:fixed;left:0;top:0;width:100vw;height:100vh;border:0;background:transparent;color-scheme:light;z-index:${TOP};pointer-events:none';`,
    "var bar=document.createElement('div');",
    `bar.style.cssText='position:fixed;left:12px;bottom:12px;display:flex;gap:8px;z-index:${TOP}';`,
    "function btn(t,fn,tip){var b=document.createElement('button');b.type='button';b.textContent=t;b.title=tip||'';",
    "b.style.cssText='font:500 13px system-ui,sans-serif;height:32px;padding:0 12px;border:1px solid rgba(255,255,255,.4);border-radius:8px;background:rgba(12,16,20,.86);color:#fff;cursor:pointer';",
    'b.onclick=fn;return b}',
    // The frame takes a moment to load, and cannot hear a command before then, so a button pressed early is kept and sent once it says it is ready.
    "var ready=0,q=[];",
    "function post(c){if(!ready){q.push(c);return}try{f.contentWindow.postMessage({source:'hand-globe-host',cmd:c},O)}catch(e){}}",
    "function note(t){var n=document.createElement('div');n.textContent=t;",
    `n.style.cssText='position:fixed;left:50%;top:16px;transform:translateX(-50%);max-width:min(480px,90vw);padding:10px 14px;border-radius:8px;background:#ffb84d;color:#1c1405;font:600 14px/1.4 system-ui,sans-serif;z-index:${TOP}';`,
    'document.documentElement.appendChild(n);setTimeout(function(){n.remove()},6000)}',
    // Where the frame says the globe is: circles {x,y,r} and rectangles {l,t,rt,b}, in the window's pixels.
    'var Z=[];',
    'function hit(x,y){for(var i=0;i<Z.length;i++){var s=Z[i];if(s.r!==undefined?Math.hypot(x-s.x,y-s.y)<=s.r:(x>=s.l&&x<=s.rt&&y>=s.t&&y<=s.b))return 1}return 0}',
    "function onMove(e){if(f.style.pointerEvents==='none'&&hit(e.clientX,e.clientY))f.style.pointerEvents='auto'}",
    "var bo=btn('Open globe',function(){post('toggle')},'Show or hide the globe');",
    "var bc=btn('Camera view',function(){post('camera')},'Show your camera full window, with the globe in your hands');bc.disabled=true;bc.style.opacity='.5';",
    "function close(){window.removeEventListener('message',onMsg);document.removeEventListener('keydown',onKey,true);document.removeEventListener('pointermove',onMove,true);document.removeEventListener('securitypolicyviolation',onCsp,true);f.remove();bar.remove()}",
    // Escape goes to the frame, which puts a country's card away first and asks to be closed only when there is none.
    "function onKey(e){if(e.key==='Escape'){if(ready){post('escape')}else{close()}}}",
    "function onMsg(e){var d=e.data;if(e.source!==f.contentWindow||e.origin!==O||!d||d.source!=='hand-globe')return;",
    "if(d.type==='close')close();",
    "else if(d.type==='ready'){ready=1;post('hello');while(q.length)post(q.shift())}",
    "else if(d.type==='zone'){Z=d.shapes||[];if(!Z.length)f.style.pointerEvents='none'}",
    "else if(d.type==='release')f.style.pointerEvents='none';",
    "else if(d.type==='state'){bo.textContent=d.open?'Hide globe':'Open globe';bc.textContent=d.camera?'Hide camera':'Camera view';bc.disabled=!d.hasCamera;bc.style.opacity=d.hasCamera?'1':'.5'}}",
    "function onCsp(e){if(/frame|child/.test(e.effectiveDirective)){close();note('This site does not allow embedded pages, so the globe cannot open here.')}}",
    'f.__close=close;',
    "window.addEventListener('message',onMsg);document.addEventListener('keydown',onKey,true);document.addEventListener('pointermove',onMove,true);document.addEventListener('securitypolicyviolation',onCsp,true);",
    "bar.appendChild(bo);bar.appendChild(bc);bar.appendChild(btn('How to use',function(){post('help')}));bar.appendChild(btn('Close globe',close));",
    'document.documentElement.appendChild(f);document.documentElement.appendChild(bar);',
    '})();',
  ];
  return lines.join('');
}

/** The bookmarklet as a `javascript:` address, ready to be a link's href or a bookmark's URL. */
export function bookmarkletHref(overlayUrl: string): string {
  return 'javascript:' + encodeURIComponent(bookmarkletCode(overlayUrl));
}
