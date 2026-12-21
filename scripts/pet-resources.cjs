const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const catalog = require('../src/persona-catalog.json');
const copyTree = require('./copy-tree.cjs');

const root = path.resolve(__dirname, '..');
const cache = path.join(root, 'assets/pet');
const source = path.resolve(root, '../J人形象设计');
const files = ['pet-data.js', 'pet-runtime.js', 'manifest.json', 'NOTICE.md'];
const digest = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

// Keep the original articulated data intact. Supplement the missing characters with their
// transparent portraits, using the same 400 × 400 artwork coordinates as the existing rigs.
function refreshAssets() {
  const { JSDOM } = require('jsdom');
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(source, 'pet/pet-data.js'), 'utf8'), context);
  vm.runInNewContext(fs.readFileSync(path.join(source, 'src/team-characters.js'), 'utf8'), context);
  const data = context.window.JPetData;
  const portraits = context.window.JTeamPersona;
  const sources = JSON.parse(fs.readFileSync(path.join(source, 'references/team-sources.json'), 'utf8'));
  const credits = [];
  data.figures = {};
  const dom = new JSDOM('');
  try {
    const parser = new dom.window.DOMParser();
    for (const [id] of catalog) {
      if (data.art[id] && data.rigs[id]) continue;
      const doc = parser.parseFromString(portraits.svg(id), 'image/svg+xml');
      const figure = doc.querySelector('g > svg');
      if (figure?.getAttribute('viewBox') !== '0 0 400 400' || !figure.childElementCount)
        throw Error('无法提取桌宠人物原图：' + id);
      data.figures[id] = figure.innerHTML;
      const origin = sources.find(entry => entry.id === id);
      if (!origin) throw Error('缺少桌宠人物来源：' + id);
      credits.push('- ' + id + '  ' + origin.url);
    }
  } finally {
    dom.window.close();
  }
  data.manifest.characters = catalog.map(([id, name]) => ({ id, name }));
  fs.writeFileSync(path.join(cache, 'pet-data.js'), 'window.JPetData=' + JSON.stringify(data) + ';\n');
  fs.writeFileSync(path.join(cache, 'manifest.json'), JSON.stringify(data.manifest, null, 2));
  const notice = fs.readFileSync(path.join(source, 'pet/NOTICE.md'), 'utf8').trimEnd();
  fs.writeFileSync(path.join(cache, 'NOTICE.md'), notice + '\n\n## 补充人物\n\n' +
    '以下桌宠人物同样来自 16Personalities / NERIS Analytics Limited。' +
    '日程应用为这些人物添加了整体姿态动画。\n\n' + credits.join('\n') + '\n');
  // The renderer is maintained by this app so standalone characters can share the same actor.
  const sha256 = Object.fromEntries(files.map(name => [name, digest(path.join(cache, name))]));
  fs.writeFileSync(path.join(cache, 'source.json'), JSON.stringify({
    source: 'J人形象设计/pet + src/team-characters.js',
    version: data.manifest.version,
    sha256,
  }, null, 2));
}

module.exports = function preparePet() {
  if (fs.existsSync(path.join(source, 'pet/pet-data.js')) &&
      fs.existsSync(path.join(source, 'src/team-characters.js')) &&
      fs.existsSync(path.join(source, 'references/team-sources.json'))) refreshAssets();

  const { sha256 } = JSON.parse(fs.readFileSync(path.join(cache, 'source.json'), 'utf8'));
  for (const name of files) {
    if (digest(path.join(cache, name)) !== sha256[name]) throw Error('桌宠资源校验失败：' + name);
  }
  const { characters } = JSON.parse(fs.readFileSync(path.join(cache, 'manifest.json'), 'utf8'));
  if (!catalog.every(([id]) => characters.some(character => character.id === id)))
    throw Error('桌宠资源缺少当前支持的 MBTI 形象');
  copyTree(cache, path.join(root, 'dist/pet/assets'));
  copyTree(path.join(root, 'src/pet'), path.join(root, 'dist/pet'));
};
