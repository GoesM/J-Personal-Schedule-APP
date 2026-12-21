import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import { installAndroidPlanner } from '../src/android-planner.mjs';

test('安卓单日页独立展示重叠日程与当日 TODO，操作保留事项和日期', async t => {
  const html = await readFile(new URL('../src/index.html', import.meta.url), 'utf8');
  const dom = new JSDOM(html, { url: 'https://planner.invalid/', pretendToBeVisual: true });
  const { window } = dom;
  const { document } = window;
  window.innerWidth = 390;
  window.AndroidNative = {};
  for (const key of ['window', 'document', 'localStorage']) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value: window[key] });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  }
  t.after(() => dom.window.close());

  const phone = installAndroidPlanner();
  assert.equal(document.querySelector('#view-week, #view-agenda'), null);
  assert.deepEqual([...document.querySelectorAll('.mobile-pages button')].map(b => b.id),
    ['page-daily', 'add', 'page-long']);

  const selected = '2026-12-14';
  const record = (id, item) => ({
    id, versions: [{ id: 'v-' + id }],
    item: { date: selected, kind: 'schedule', done: false, ...item },
  });
  const morning = record('morning', {title:'研究讨论', start:'09:00', end:'11:00',
    location:'社区中心，二楼多功能厅', notes:'带上会议记录，结束前核对下周计划。'});
  const overlap = record('overlap', {title:'材料收件', start:'09:30', end:'10:00'});
  const task = record('task', {title:'提交报告', kind:'todo', children:[{id:'proof', title:'校对附录', kind:'todo', done:false}]});
  const later = record('tomorrow', {title:'明日会议', date:'2026-12-15', start:'08:00', end:'09:00'});
  const items = [later, overlap, task, morning];
  const added = [], edited = [], toggled = [];
  const page = phone.day({selected, items, onNew:(...args)=>added.push(args),
    onEdit:(...args)=>edited.push(args), onToggle:(...args)=>toggled.push(args)});
  document.querySelector('#calendar').replaceChildren(page);
  phone.layoutCards(items, []);
  assert.equal(page.querySelector('.todo strong').textContent, task.item.title);
  assert.match(page.querySelector('.todo summary').textContent, /0\/1/);

  const sections = [...document.querySelectorAll('.phone-agenda > section')];
  assert.equal(sections.length, 2);
  const ids = (section, selector) => [...section.querySelectorAll(selector)].map(card => card.dataset.itemId);
  assert.deepEqual(ids(sections[0], '.event[data-item-id]'), ['morning','overlap']);
  assert.deepEqual(ids(sections[1], '.todo[data-item-id]'), ['task']);
  assert.equal(page.querySelector('.event-resize, .pane-splitter, [data-item-id="tomorrow"]'), null);
  const first = page.querySelector('[data-item-id="morning"]');
  for (const text of [morning.item.title, morning.item.location, morning.item.notes])
    assert.ok(first.textContent.includes(text), '日程卡片缺少 ' + text);
  const eventTimes = [...sections[0].querySelectorAll('.phone-event')].map(row =>
    [...row.querySelectorAll('time')].map(time => time.textContent));
  assert.deepEqual(eventTimes, [['09:00','11:00'], ['09:30','10:00']]);
  sections[0].querySelector('.add-schedule').click();
  sections[1].querySelector('.add-todo').click();
  assert.deepEqual(added, [[selected,true],[selected,false]]);

  const byText = (root, label) => [...root.querySelectorAll('button')].find(b => b.textContent.includes(label));
  byText(first, morning.item.title).click();
  assert.equal(edited.at(-1)[1], morning);
  first.querySelector('.check-toggle').click();
  assert.equal(toggled.at(-1)[0], morning);
  const taskCard = page.querySelector('[data-item-id="task"]');
  const details = taskCard.querySelector('details');
  details.open = true;
  details.dispatchEvent(new window.Event('toggle'));
  byText(details, '校对附录').click();
  assert.equal(edited.at(-1)[1], task);
  assert.deepEqual(edited.at(-1)[2], ['proof']);
  details.querySelector('input[type=checkbox]').click();
  assert.equal(toggled.at(-1)[0], task);
  assert.deepEqual(toggled.at(-1)[1], ['proof']);

  let chosen = '';
  const rail = document.querySelector('#date-nav');
  rail.replaceChildren(phone.dateRail(selected, date => {chosen = date;}, items));
  assert.equal(rail.querySelector('[aria-pressed="true"]').dataset.date, selected);
  rail.querySelector('[data-date="2026-12-15"]').click();
  assert.equal(chosen, '2026-12-15');
});

test('宽屏 Android 固定单日，切页保留位置，版本取自 APK', async t => {
  const bundle = await build({ entryPoints: ['src/app.mjs'], bundle: true, write: false, platform: 'browser' });
  const dom = new JSDOM(await readFile('src/index.html', 'utf8'), {
    url: 'https://app.example.invalid', runScripts: 'outside-only', pretendToBeVisual: true,
  });
  const w = dom.window, d = w.document, $ = id => d.getElementById(id);
  t.after(() => w.close());
  w.innerWidth = 1024;
  w.AndroidNative = {};
  $('dialog').showModal = () => $('dialog').setAttribute('open', '');
  $('dialog').close = () => $('dialog').removeAttribute('open');
  w.native = { version: '9.5.7', invoke: async method => {
    switch (method) {
      case 'settings': return {};
      case 'appearance': return { persona: 'ISTJ', platform: 'android' };
      case 'list': return [];
      case 'mkdir': case 'ready': case 'panelSnapshot': return;
      case 'latestRelease': return { tag_name: 'v9.5.7' };
      default: throw Error('Unexpected call ' + method);
    }
  }};
  w.eval(bundle.outputFiles[0].text);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(d.body.dataset.view, 'agenda');
  assert.equal($('view-week'), null);
  assert.equal($('release-banner').hidden, true);
  assert.equal(d.querySelectorAll('.phone-date').length, 5);
  $('calendar').scrollTop = 312;
  $('page-long').click();
  assert.equal(d.body.dataset.page, 'long');
  $('add').click();
  assert.equal(d.querySelector('[name=entryType]').value, 'longtodo');
  $('cancel').click();
  $('page-daily').click();
  assert.equal($('calendar').scrollTop, 312);
  $('next').click();
  assert.equal($('calendar').scrollTop, 0);
  $('settings').click();
  assert.match($('settings-version-status').textContent, /9\.5\.7/);
});
