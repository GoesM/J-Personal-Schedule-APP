const fs = require('node:fs');
const path = require('node:path');

const project = path.resolve(__dirname, '..');
const catalog = require('../src/persona-catalog.json');

// An alias name is part of the installed app's identity. Catch missing or renamed
// aliases before packaging, especially for launchers upgrading an existing install.
function launcherIds() {
  const ids = catalog.map(([id]) => id);
  if (ids.length !== 16 || new Set(ids).size !== 16 || ids.some(id => !/^[EI][NS][TF][JP]$/.test(id))) {
    throw new Error('人物目录应包含全部 16 个不同的 MBTI 类型');
  }
  const manifest = fs.readFileSync(path.join(project, 'android/AndroidManifest.xml'), 'utf8');
  const known = new Set();
  for (const [tag] of manifest.matchAll(/<activity-alias\b[^>]*>/g)) {
    const id = tag.match(/android:name="\.Icon([A-Z]+)"/)?.[1];
    if (!id) continue;
    const icon = tag.match(/android:icon="([^"]+)"/)?.[1];
    if (!ids.includes(id) || known.has(id) || icon !== '@mipmap/icon_' + id.toLowerCase()) {
      throw new Error('Android 启动图标别名与人物目录不匹配：' + id);
    }
    known.add(id);
  }
  for (const id of ids) {
    if (!known.has(id)) throw new Error('AndroidManifest.xml 缺少启动图标别名 .Icon' + id);
  }
  return ids;
}

module.exports = function resources(destination) {
  const ids = launcherIds();
  function output(directory, filename, content) {
    fs.mkdirSync(path.join(destination, directory), { recursive: true });
    fs.writeFileSync(path.join(destination, directory, filename), content);
  }
  const items = ids.map(id => '    <item>' + id + '</item>').join('\n');
  output('values', 'persona_ids.xml',
    '<resources>\n  <string-array name="persona_ids" translatable="false">\n' + items +
    '\n  </string-array>\n</resources>\n');

  for (const id of ids) {
    const name = id.toLowerCase();
    const source = path.join(project, 'assets/personas', id);
    const colors = fs.readFileSync(path.join(source, 'colors.xml'), 'utf8');
    output('values', name + '.xml', colors.replaceAll('j_app_background', name + '_background'));
    output('drawable-xxxhdpi', name + '_foreground.png', fs.readFileSync(path.join(source, 'android-foreground.png')));
    output('mipmap-anydpi-v26', 'icon_' + name + '.xml',
      '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/' +
      name + '_background"/><foreground android:drawable="@drawable/' + name + '_foreground"/></adaptive-icon>');
  }
};
