import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';

test('legacy startup, cloud pairing, conflict-free drafts and manual release actions use the main UI', async t => {
  const bundle = await build({
    entryPoints:['src/app.mjs'], bundle:true, write:false, platform:'browser',
    plugins:[{ name:'test-cloud', setup(b) {
      b.onResolve({filter:/^\.\/sync\.mjs$/}, () => ({path:'cloud',namespace:'test'}));
      b.onLoad({filter:/.*/,namespace:'test'}, () => ({contents:
        'export const {configureCloud, synchronize, remoteChanged, hasPendingChanges} = window.testCloud;'}));
    }}],
  });
  const dom = new JSDOM(await readFile('src/index.html','utf8'), {
    url:'https://app.example.invalid', runScripts:'outside-only', pretendToBeVisual:true,
  });
  t.after(() => dom.window.close());
  const w=dom.window, d=w.document, $=id=>d.getElementById(id);
  const dialog=$('dialog');
  dialog.showModal=()=>dialog.setAttribute('open','');
  dialog.close=()=>dialog.removeAttribute('open');
  let binding={ url:'https://legacy.invalid/old.git' }, opened=0, probes=0, imports=[], pending=false, exits=0;
  w.testCloud={
    configureCloud: async (pair, previous, merge) => {
      imports.push({url:pair.url,code:pair.code,merge});
      binding = {mode:'cloud',url:pair.url,instance:'testing'};
      return binding;
    },
    synchronize: async()=>{probes++;return '已同步';},
    hasPendingChanges: async()=>pending,
    remoteChanged: async()=>{probes++;return false;},
  };
  w.native={invoke:async method=>{
    switch(method) {
      case 'settings':return binding;
      case 'list':return [];
      case 'mkdir':case 'ready':return;
      case 'appearance':return {persona:'ISTJ',platform:'windows'};
      case 'latestRelease':return {tag_name:'v99.0.1'};
      case 'openRelease':opened++;return;
      case 'exit':exits++;return;
      default:throw Error('Unexpected native call: '+method);
    }
  }};
  w.eval(bundle.outputFiles[0].text);
  await new Promise(resolve=>setTimeout(resolve,20));
  assert.match($('status').textContent,/本地模式/);
  assert.equal(probes,0);
  assert.equal($('release-banner').hidden,false);
  $('release-banner').querySelector('.release-open').click();
  assert.equal(opened,1);
  $('release-banner').lastElementChild.click();
  assert.equal($('release-banner').hidden,true);
  $('sync').click();
  const input=name=>d.querySelector('[name="'+name+'"]');
  assert.equal(input('url').value,'');
  assert.equal(input('importLocal').checked,true);
  input('url').value='https://example.invalid/jschedule';
  input('code').value='js1.sample.sample';
  $('form').dispatchEvent(new w.Event('submit',{cancelable:true}));
  await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(dialog.open,false);
  assert.deepEqual(imports,[{url:'https://example.invalid/jschedule',code:'js1.sample.sample',merge:true}]);
  $('settings').click();
  assert.equal(input('importLocal').checked,false);
  assert.equal(input('code').required,false);
  input('url').value='https://elsewhere.invalid/jschedule';
  input('url').dispatchEvent(new w.Event('input',{bubbles:true}));
  assert.equal(input('code').required,true);
  d.querySelector('.settings-version button').click();
  await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(d.querySelector('.settings-release').hidden,false);
  w.dispatchEvent(new w.Event('focus'));
  await new Promise(resolve=>setTimeout(resolve,550));
  assert.equal(probes,0,'background refresh is deferred while a form is open');
  assert.equal(input('url').value,'https://elsewhere.invalid/jschedule');
  $('cancel').click();
  pending=true;
  const prompts=[];
  w.confirm=message=>{prompts.push(message);return true;};
  w.dispatchEvent(new w.Event('native-exit-request'));
  await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(prompts.length,1);
  assert.match(prompts[0],/尚未上传/);
  assert.equal(probes,1);
  assert.equal(exits,1);
});
