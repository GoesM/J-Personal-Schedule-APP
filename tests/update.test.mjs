import { test } from 'node:test';
import assert from 'node:assert/strict';
import { releaseChecker, newerRelease } from '../src/update-check.mjs';
import { pairingFields, pastedPair } from '../src/update-pairing.mjs';
import { syncQueue } from '../src/update-sync-queue.mjs';

test('compares stable versions numerically and accepts historic two-part tags', () => {
  assert.ok(newerRelease('v2.10.0', '2.9.8'));
  for (const tag of ['v2.0', '1.9.99', 'v2.0.1-beta', 'https://invalid.example/'])
    assert.equal(newerRelease(tag, '2.0.0'), false);
});

test('daily release checks share a request, persist postponement, allow manual override', async () => {
  const values = new Map(), day = 86400000;
  const storage = { getItem: k => values.get(k), setItem: (k, v) => values.set(k, v) };
  let at = day, tag = 'v2.0.1', requests = 0;
  const make = () => releaseChecker({ installed: '2.0.0', storage, now: () => at,
    latest: async () => { requests++; return {tag_name: tag}; } });
  const first = make();
  assert.deepEqual(await Promise.all([first.check(), first.check(true)]), [tag, tag]);
  assert.equal(requests, 1);
  first.dismiss(tag, false);
  const reopened = make();
  assert.equal(await reopened.check(), '');
  assert.equal(requests, 1);
  at += day;
  assert.equal(await reopened.check(), tag);
  reopened.dismiss(tag, true);
  at += day;
  assert.equal(await reopened.check(), '');
  assert.equal(await reopened.check(true), tag);
  tag = 'v2.0.2';
  at += day;
  assert.equal(await reopened.check(), tag);
});

test('failed update check can be retried manually without automatic request storms', async () => {
  let n = 0;
  const instance = releaseChecker({ installed: '2.0.0', storage: {}, now: () => 12345,
    latest: async () => { if (++n === 1) throw Error('offline'); return {tag_name: 'v2.0.1'}; } });
  await assert.rejects(instance.check(), /offline/);
  assert.equal(await instance.check(), '');
  assert.equal(n, 1);
  assert.equal(await instance.check(true), 'v2.0.1');
});

test('pre-filled two-line config and same-server credential reuse', () => {
  const url = 'https://example.invalid/jschedule', code = 'js1.example.sample';
  assert.deepEqual(pastedPair('  '+url+'/\r\n'+code+'\n'), {url, code});
  assert.equal(pastedPair(url+'\ninvalid'), null);
  const current = {mode:'cloud', url};
  assert.deepEqual(pairingFields(url+'/', '', current), {url, code:''});
  assert.throws(() => pairingFields(url, '', { url, token:'legacy' }));
  assert.throws(() => pairingFields(url+'/other', '', current));
  for (const bad of ['http://example.invalid','https://user@example.invalid','https://example.invalid/?secret=x'])
    assert.throws(() => pairingFields(bad, code));
});

test('edits batch together, defer through editing and retry after reconnect', async () => {
  let task, blocked = true, enabled = true, fail = true;
  const runs=[], failures=[];
  const queue = syncQueue({ enabled: () => enabled, busy: () => blocked,
    setTimer: fn => {task=fn; return 1;}, clearTimer: () => { task=null; },
    failed: e => failures.push(e.message),
    run: async push => {runs.push(push); if(fail) throw Error('offline');},
  });
  queue.edited(); queue.edited(); queue.refresh();
  await task();
  assert.deepEqual(runs, []);
  blocked=false;
  await task();
  assert.deepEqual(runs, [true]);
  assert.deepEqual(failures, ['offline']);
  fail=false;
  await queue.refreshNow();
  assert.deepEqual(runs, [true,true]);
  assert.equal(task, null);
  await queue.refreshNow();
  assert.deepEqual(runs, [true,true,false]);
  enabled=false;
  queue.edited();
  await queue.refreshNow();
  assert.deepEqual(runs, [true,true,false]);
});
