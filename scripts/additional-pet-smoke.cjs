/** node scripts/additional-pet-smoke.cjs. Checks built artwork without starting the planner. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const catalog = require('../src/persona-catalog.json');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist/pet');
const dom = new JSDOM(fs.readFileSync(path.join(dist, 'pet.html'), 'utf8'), {
  runScripts: 'outside-only', pretendToBeVisual: true,
});
const { window } = dom;
window.matchMedia = () => ({ matches: false });
window.petHost = { call: async () => {}, onEvent(handler) { this.receive = handler; } };
try {
  for (const file of ['assets/pet-data.js', 'assets/pet-runtime.js', 'actor.js'])
    window.eval(fs.readFileSync(path.join(dist, file), 'utf8'));

  const { petHost, JPet, document } = window;
  const actor = document.querySelector('j-pet');
  const variants = new Set();
  for (const [id] of catalog) {
    petHost.receive({ type: 'snapshot', value: { persona: id } });
    for (const state of JPet.manifest.states) {
      petHost.receive({ type: 'motion', value: { direction: 1, state } });
      assert.equal(actor.shadowRoot.querySelector('svg').getAttribute('aria-label'), id + ' ' + state);
      const shapes = actor.shadowRoot.querySelectorAll('path,polygon,rect,circle,ellipse');
      assert(shapes.length > 5, '缺少人物形状 ' + id);
      if (state === 'idle') variants.add([...shapes].map(e => e.outerHTML).join(''));
      const pose = JPet.pose(id, state, .15);
      assert(!pose.includes('NaN') && !pose.includes('undefined'), id + ' ' + state);
      if (window.JPetData.figures[id])
        assert.notEqual(pose, JPet.pose(id, state, .08), '动作缺少变化 ' + id + ' ' + state);
    }
  }
  assert.equal(variants.size, catalog.length, '存在重复显示的人物');
  console.log('PET_PERSONA_SMOKE', JSON.stringify({
    characters: catalog.length, distinctFigures: variants.size, poses: variants.size * JPet.manifest.states.length,
  }));
} finally {
  window.close();
}
