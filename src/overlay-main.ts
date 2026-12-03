// One page, two jobs. Opened on its own it explains itself and gives out the bookmark. Embedded in another page (which is
// what the bookmark does) it is the globe. Each job loads only its own code, so the instructions do not pull in the globe,
// the hand model or the map.
const root = document.getElementById('app');
if (!root) throw new Error('The page has no #app element.');
const embedded = window.self !== window.top;
document.documentElement.dataset.mode = embedded ? 'overlay' : 'page';

void (async () => {
  if (embedded) {
    const { startApp } = await import('./globe/app.ts');
    startApp(root);
  } else {
    const { renderInstructions } = await import('./instructions-page.ts');
    renderInstructions(root);
  }
})();
