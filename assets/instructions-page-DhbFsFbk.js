import{n as e,r as t,t as n}from"./guidance-oHfDs_2l.js";var r=`hand-globe-frame`,i=`2147483647`;function a(e,t={}){let n=t.meetHosts??[`meet.google.com`];return[`(function(){`,`var ID='${r}';`,`var U=${JSON.stringify(e)};`,`if(${JSON.stringify(n)}.indexOf(location.hostname)>=0){`,`if(window.__handGlobe){window.__handGlobe.show();return}`,`var B=new URL('./',U).href;`,`fetch(B+'meet.js').then(function(r){if(!r.ok)throw Error('HTTP '+r.status);return r.text()}).then(function(t){`,`var u=URL.createObjectURL(new Blob([t],{type:'text/javascript'}));`,`try{if(window.trustedTypes)u=trustedTypes.createPolicy('hand-globe-loader',{createScriptURL:function(x){return x}}).createScriptURL(u)}catch(e){alert("Hand globe downloaded, but Meet's security settings would not let it run.");return}`,`var s=document.createElement('script');s.dataset.base=B;${t.test?`s.dataset.test='1';`:``}s.src=u;`,`s.onerror=function(){alert("Hand globe downloaded, but Meet's security settings stopped it from running.")};`,`document.head.appendChild(s)}).catch(function(e){alert('Hand globe could not start ('+e.message+'). Your network may block '+B)});return}`,`var old=document.getElementById(ID);`,`if(old){if(old.__close){old.__close()}else{old.remove()}return}`,`var O=new URL(U).origin;`,`var f=document.createElement('iframe');`,`f.id=ID;f.title='Hand globe';f.allow='camera';f.src=U;`,`f.style.cssText='position:fixed;left:0;top:0;width:100vw;height:100vh;border:0;background:transparent;color-scheme:light;z-index:${i};pointer-events:none';`,`var bar=document.createElement('div');`,`bar.style.cssText='position:fixed;left:12px;bottom:12px;display:flex;gap:8px;z-index:${i}';`,`function btn(t,fn,tip){var b=document.createElement('button');b.type='button';b.textContent=t;b.title=tip||'';`,`b.style.cssText='font:500 13px system-ui,sans-serif;height:32px;padding:0 12px;border:1px solid rgba(255,255,255,.4);border-radius:8px;background:rgba(12,16,20,.86);color:#fff;cursor:pointer';`,`b.onclick=fn;return b}`,`var ready=0,q=[];`,`function post(c){if(!ready){q.push(c);return}try{f.contentWindow.postMessage({source:'hand-globe-host',cmd:c},O)}catch(e){}}`,`function note(t){var n=document.createElement('div');n.textContent=t;`,`n.style.cssText='position:fixed;left:50%;top:16px;transform:translateX(-50%);max-width:min(480px,90vw);padding:10px 14px;border-radius:8px;background:#ffb84d;color:#1c1405;font:600 14px/1.4 system-ui,sans-serif;z-index:${i}';`,`document.documentElement.appendChild(n);setTimeout(function(){n.remove()},6000)}`,`var Z=[];`,`function hit(x,y){for(var i=0;i<Z.length;i++){var s=Z[i];if(s.r!==undefined?Math.hypot(x-s.x,y-s.y)<=s.r:(x>=s.l&&x<=s.rt&&y>=s.t&&y<=s.b))return 1}return 0}`,`function onMove(e){if(f.style.pointerEvents==='none'&&hit(e.clientX,e.clientY))f.style.pointerEvents='auto'}`,`var bo=btn('Open globe',function(){post('toggle')},'Show or hide the globe');`,`var bc=btn('Camera view',function(){post('camera')},'Show your camera full window, with the globe in your hands');bc.disabled=true;bc.style.opacity='.5';`,`function close(){window.removeEventListener('message',onMsg);document.removeEventListener('keydown',onKey,true);document.removeEventListener('pointermove',onMove,true);document.removeEventListener('securitypolicyviolation',onCsp,true);f.remove();bar.remove()}`,`function onKey(e){if(e.key==='Escape'){if(ready){post('escape')}else{close()}}}`,`function onMsg(e){var d=e.data;if(e.source!==f.contentWindow||e.origin!==O||!d||d.source!=='hand-globe')return;`,`if(d.type==='close')close();`,`else if(d.type==='ready'){ready=1;post('hello');while(q.length)post(q.shift())}`,`else if(d.type==='zone'){Z=d.shapes||[];if(!Z.length)f.style.pointerEvents='none'}`,`else if(d.type==='release')f.style.pointerEvents='none';`,`else if(d.type==='state'){bo.textContent=d.open?'Hide globe':'Open globe';bc.textContent=d.camera?'Hide camera':'Camera view';bc.disabled=!d.hasCamera;bc.style.opacity=d.hasCamera?'1':'.5'}}`,`function onCsp(e){if(/frame|child/.test(e.effectiveDirective)){close();note('This site does not allow embedded pages, so the globe cannot open here.')}}`,`f.__close=close;`,`window.addEventListener('message',onMsg);document.addEventListener('keydown',onKey,true);document.addEventListener('pointermove',onMove,true);document.addEventListener('securitypolicyviolation',onCsp,true);`,`bar.appendChild(bo);bar.appendChild(bc);bar.appendChild(btn('How to use',function(){post('help')}));bar.appendChild(btn('Close globe',close));`,`document.documentElement.appendChild(f);document.documentElement.appendChild(bar);`,`})();`].join(``)}function o(e){return`javascript:`+encodeURIComponent(a(e))}var s=`https://github.com/geekofycoder/hand-globe`;function c(r){let i=new URL(location.href);i.search=``,i.hash=``;let a=i.href,c=o(a);r.innerHTML=`
    <main class="shell">
      <header class="top">
        <h1>Hand globe</h1>
        <p>Open a 3D globe over any web page. Turn it with the mouse or your hands, and click a country to read about it. The camera and the hand tracking run in your browser, and the video is not sent anywhere.</p>
      </header>

      <section class="block">
        <h2>Add it to your bookmarks</h2>
        <p>Drag this button to your bookmarks bar.</p>
        <p><a id="bookmarklet" class="btn primary" href="#">Hand globe</a></p>
        <p class="muted">If you cannot drag it, copy the code and paste it as the address of a new bookmark.</p>
        <p class="note">Added a Hand globe bookmark before 3 December 2026 (the day the mouse, the country cards and Google Meet were added)? Delete it and drag this button again. The old one cannot pass the mouse to the globe, and the page will say so.</p>
        <div class="row">
          <button type="button" class="btn" id="copy">Copy the bookmarklet code</button>
          <button type="button" class="btn" id="try">Try it on this page</button>
          <span class="muted" id="copied" role="status"></span>
        </div>
        <p class="muted">The bookmark opens <code id="where"></code> over the page you are on.</p>
      </section>

      <section class="block">
        <h2>Use it</h2>
        <ol>
          <li>Go to any page and click the bookmark. Buttons appear at the bottom left of the page.</li>
          <li>Press Open globe. The globe appears in the middle of the page, turning slowly.</li>
          <li>Use the mouse, or allow the camera when the browser asks and use your hands. The camera is optional, and the mouse works without it. The browser asks the first time you use it on a site, and remembers your answer for that site.</li>
          <li>The How to use button brings the instructions back. Click Close globe, press Escape, or click the bookmark again to put it away. Clicks on the page still work everywhere except on the globe.</li>
        </ol>
      </section>

      <section class="block">
        <h2>With the mouse</h2>
        <dl id="mouse"></dl>
      </section>

      <section class="block">
        <h2>With your hands</h2>
        <dl id="gestures"></dl>
      </section>

      <section class="block">
        <h2>The card about a country</h2>
        <p>Click a country and the globe turns to face it. The country is picked out and a card beside it gives its capital, population and area, and a few sentences about its size and neighbours.</p>
        <p class="muted">Everything on the card is worked out from two sources: the map itself (area and neighbours) and Natural Earth's table (names, regions, capitals and population). Nothing is written by hand for a particular country. The population is Natural Earth's estimate for the year shown, usually 2019, so a ranking is said as "one of the 5 largest" and never as an exact place. Areas are measured from a map at 1:50 million, so small islands and small states are rough. Where a country's status is disputed, the card says so and shows it as Natural Earth draws it.</p>
      </section>

      <section class="block">
        <h2>Camera view</h2>
        <p>Press Camera view to see yourself full window, with the globe in your hands, as in the video that started this project. Press it again to go back to the page.</p>
      </section>

      <section class="block">
        <h2>In Google Meet</h2>
        <p>On meet.google.com the bookmark does something different: it puts the globe into your own camera video, so everyone in the call sees it, not only you.</p>
        <ol>
          <li>Join your call and click the bookmark. A small panel appears at the top left of Meet. Drag its title bar to put it wherever suits (the arrow keys move it too), and click the title bar to fold it up. It remembers where you left it.</li>
          <li>Turn your camera off and on once with Meet's camera button. The bookmark can only see a camera that Meet starts after the bookmark ran, and the panel reminds you until it can see one.</li>
          <li>Press Show globe in my video, or open it with your hands as above. Type a country in the panel, or pick one with a quick pinch, and a card about it is drawn into your video beside the globe.</li>
        </ol>
        <p class="muted">Your own preview in Meet is a mirror of the video that is sent, so writing in it looks backwards to you and reads correctly to everyone else. The panel shows the same facts for you to read. The hand tracking runs on Meet's page and downloads about 25 MB the first time. Click the bookmark again after a reload or a new meeting.</p>
        <h3>Present an Excel dashboard in your video</h3>
        <p>The panel's Dashboard tab puts an Excel file beside you in your video, one sheet at a time, so the call sees you and the numbers together.</p>
        <ol>
          <li>Open the Dashboard tab and drop an .xlsx file on the panel (or choose one, or press Try the sample). Each visible sheet becomes a slide. The file is read in your browser and is not uploaded.</li>
          <li>Press Show dashboard in my video, or open it with your hands: pinch with both hands, bring them together, and pull them apart. Use ‹ and › (or the arrow keys) to change sheet.</li>
          <li>Move it by holding up two fingers on one hand and moving the hand; lower the fingers to let go. Resize it with one hand: curl your middle, ring and little fingers, then spread your thumb and index finger apart to make it bigger, or bring them together to make it smaller. Swipe a flat open hand quickly to your left for the next sheet, or to your right for the previous one. While the dashboard is showing, or its tab is open, your hands do not reach the globe.</li>
          <li>A whole sheet is small on video, so zoom in: press a chart's name to fill the card with that chart, drag the box on the small picture of the sheet, or scroll on it. Size and Left, Centre, Right place the card, and you can drag it on the What others see picture with the mouse.</li>
          <li>What others see, under the controls, is your video as the call sees it, the right way round.</li>
        </ol>
        <p class="muted">The numbers are the ones saved in the file; nothing is recalculated. Cells, colours, borders, pictures, text boxes and the usual charts are drawn. Conditional formatting, sparklines and slicers are not yet, and the panel says when a sheet has them. Turn off Meet's background blur or background image while presenting: they may blur the dashboard.</p>
      </section>

      <section class="block">
        <h2>Good to know</h2>
        <ul>
          <li>It was built and checked in Chrome. Other Chromium browsers, such as Edge and Brave, should work too. The first start loads about 22 MB of hand-tracking files.</li>
          <li>Some sites do not allow embedded pages, and some do not allow them to use the camera. There the bookmark says so, and the globe cannot run.</li>
          <li>The gesture settings, including the quick pinch that picks a country, have not been tried with real hands yet, so they may need adjusting.</li>
          <li>The Google Meet part was checked against a stand-in page that sends the same security rules as Meet, not in a live call.</li>
          <li>The map, and the names, capitals and populations on the country card, come from Natural Earth data. The source code, the libraries and their licences are at <a href="${s}">github.com/geekofycoder/hand-globe</a>.</li>
        </ul>
      </section>
    </main>`;let l=r.querySelector(`#bookmarklet`);l.href=c,l.addEventListener(`click`,e=>{e.preventDefault(),location.href=c}),r.querySelector(`#where`).textContent=a;let u=r.querySelector(`#copied`);r.querySelector(`#copy`).addEventListener(`click`,async()=>{try{await navigator.clipboard.writeText(c),u.textContent=`Copied. Paste it as the address of a new bookmark.`}catch{u.textContent=`Could not copy. Right-click the Hand globe button and choose "Copy link address".`}}),r.querySelector(`#try`).addEventListener(`click`,()=>{location.href=c});let d=(e,t)=>{let n=r.querySelector(e);for(let e of t){let t=document.createElement(`dt`);t.textContent=e.title;let r=document.createElement(`dd`);r.textContent=e.text,n.append(t,r)}};d(`#mouse`,[n]),d(`#gestures`,[...e,t])}export{c as renderInstructions};