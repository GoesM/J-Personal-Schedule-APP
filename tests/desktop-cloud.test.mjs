import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import { once, EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { X509Certificate, randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, rmdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import client from '../desktop/cloud.cjs';

const execute = promisify(execFile);
const token = randomBytes(32).toString('base64url');
const instance = randomUUID();
const base = { mode:'cloud', url:'https://example.invalid/jschedule', code:'js1.ca.' + token, instance };

test('pairing isolates credentials by normalized server address and strips legacy secrets', () => {
  const saved = client.configuration({...base, url:'https://EXAMPLE.invalid:443/jschedule/', token:'old', user:'old'});
  assert.deepEqual(saved, base);
  assert.deepEqual(client.publicSettings(saved), {mode:'cloud', url:base.url, instance});
  assert.deepEqual(client.publicSettings({url:base.url, token}), {mode:'legacy'});
  assert.deepEqual(client.publicSettings({}), {});
  assert.equal(client.configuration({...base, code:''}, saved).code, saved.code);
  for (const url of ['https://else.invalid/jschedule', base.url+'/other', base.url.replace('.invalid', '.invalid:444')])
    assert.throws(() => client.configuration({...base, url, code:''}, saved), /授权码/);
  for (const code of [token, 'js1.ca.'+token+'!', 'js1.'+'A'.repeat(64)+'.'+token])
    assert.throws(() => client.configuration({...base, code}), /授权码/);
  for (const url of ['http://example.invalid', 'https://u:p@example.invalid', base.url+'?q', base.url+'#fragment', base.url+'/../other'])
    assert.throws(() => client.configuration({...base, url}), /HTTPS/);
  assert.throws(() => client.configuration({...base, instance:'invalid'}), /标识/);
});

test('rejects unrecognized operations, malformed bodies and stale instances before any network call', async t => {
  const request = t.mock.method(https, 'request', () => { throw Error('unexpected HTTP request'); });
  for (const args of [
    {path:'/v1/other'}, {path:'/v1/status', body:{}}, {path:'/v1/status', config:null},
    {path:'/v1/sync', body:{instance}, config:base}, {path:'/v1/sync', body:[]},
    {path:'/v1/sync', body:'invalid'}, {path:'/v1/sync', body:{instance:randomUUID()}},
    {path:'/v1/sync', body:{instance, text:'长'.repeat(1024*1024)}},
  ]) await assert.rejects(client.cloud(base, args), /操作无效|已切换|3 MiB/);
  await assert.rejects(client.cloud({url:base.url, branch:'main', token}, {path:'/v1/status'}), /HTTPS/);
  assert.equal(request.mock.callCount(), 0);
});

test('version check uses the fixed public GitHub API without credentials and returns only the tag', async t => {
  let result = {tag_name:'v2.0.1', assets:['unused']};
  const urls = [];
  t.mock.method(https, 'request', (url, options, receive) => {
    urls.push(url.href);
    assert.equal(options.headers.Authorization, undefined);
    assert.equal(options.rejectUnauthorized, true);
    const req = new EventEmitter();
    req.end = () => receive(Object.assign(Readable.from([Buffer.from(JSON.stringify(result))]), {statusCode:200}));
    return req;
  });
  assert.deepEqual(await client.latestRelease(), {tag_name:'v2.0.1'});
  result = {};
  await assert.rejects(client.latestRelease(), /标签/);
  assert.deepEqual([...new Set(urls)], ['https://api.github.com/repos/GoesM/J-Personal-Schedule-APP/releases/latest']);
  assert.equal(client.releaseURL, 'https://github.com/GoesM/J-Personal-Schedule-APP/releases/latest');
});

function opensslPath() {
  const paths = ['openssl'];
  if (process.platform === 'win32') {
    // Git for Windows includes OpenSSL even when only git.exe is on PATH.
    const git = spawnSync('git', ['--exec-path'], {encoding:'utf8', windowsHide:true});
    if (git.status === 0) paths.push(resolve(git.stdout.trim(), '../../bin/openssl.exe'),
      resolve(git.stdout.trim(), '../../../usr/bin/openssl.exe'));
  }
  return paths.find(exe => spawnSync(exe, ['version'], {stdio:'ignore', windowsHide:true}).status === 0);
}

test('loopback HTTPS checks pairing, certificate identity, redirects, bounded replies and error privacy', async t => {
  const openssl = opensslPath();
  if (!openssl) { t.skip('OpenSSL unavailable'); return; }
  const directory = await mkdtemp(join(tmpdir(), 'jschedule-test-tls-'));
  const key = join(directory, 'key.pem'), cert = join(directory, 'cert.pem');
  t.after(async () => { await rm(key, {force:true}); await rm(cert, {force:true}); await rmdir(directory); });
  await execute(openssl, ['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
    '-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost','-keyout',key,'-out',cert], {windowsHide:true});
  const pem = await readFile(cert);
  const certificate = new X509Certificate(pem);
  const pin = certificate.fingerprint256.replaceAll(':','').toLowerCase();
  const seen = [];
  let status = 200, reply = {instance, cursor:7};
  const server = https.createServer({key:await readFile(key), cert:pem}, async (req,res) => {
    const bytes = [];
    for await (const chunk of req) bytes.push(chunk);
    seen.push({path:req.url, method:req.method, auth:req.headers.authorization, body:Buffer.concat(bytes).toString()});
    res.writeHead(status, status===302 ? {Location:'/redirect-target'} : {'Content-Type':'application/json'});
    res.end(JSON.stringify(reply));
  });
  server.listen(0, 'localhost');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const {port,address} = server.address();
  const url = 'https://localhost:'+port+'/jschedule';
  const saved = {...base, url, code:'js1.'+pin+'.'+token};
  const poll = {path:'/v1/status'}, batch = {instance, cursor:0, ops:[]};
  assert.deepEqual(await client.cloud({}, {...poll, config:saved}), reply);
  assert.deepEqual(await client.cloud(saved, {path:'/v1/sync', body:batch}), reply);
  assert.deepEqual(seen, [
    {path:'/jschedule/v1/status', method:'GET', auth:'Bearer '+token, body:''},
    {path:'/jschedule/v1/sync', method:'POST', auth:'Bearer '+token, body:JSON.stringify(batch)},
  ]);

  const ca = {...saved, code:'js1.ca.'+token};
  const ip = address.includes(':') ? '['+address+']' : address;
  for (const config of [ca, {...saved, code:'js1.'+'0'.repeat(64)+'.'+token}, {...saved, url:url.replace('localhost', ip)}])
    await assert.rejects(client.cloud(config, poll), /证书/);
  const clock = t.mock.method(Date, 'now', () => Date.parse(certificate.validTo) + 1);
  try { await assert.rejects(client.cloud(saved, poll), /证书/); } finally { clock.mock.restore(); }
  assert.equal(seen.length, 2, 'failed handshakes must not send HTTP credentials');

  // Trust this test certificate for one fresh Node process, as a stand-in for a public CA.
  const child = await execute(process.execPath, ['-e',
    "require('./desktop/cloud.cjs').cloud(JSON.parse(process.env.TEST_CLOUD),{path:'/v1/status'}).then(r=>console.log(r.cursor))"],
    {cwd:new URL('../',import.meta.url), env:{...process.env, NODE_EXTRA_CA_CERTS:cert, TEST_CLOUD:JSON.stringify(ca)}});
  assert.equal(child.stdout.trim(), '7');

  for (const [httpStatus, json, expected] of [
    [302, {}, /HTTP 302|重定向/], [401, {detail:token}, /授权/], [403, {detail:token}, /授权/],
    [409, {error:'instance_mismatch', detail:token}, /instance_mismatch/],
    [409, {error:token}, /不一致/], [429, {}, /频繁/], [500, {detail:token}, /HTTP 500/],
    [200, [], /JSON/], [200, {text:'x'.repeat(3*1024*1024)}, /3 MiB/],
  ]) {
    status = httpStatus; reply = json;
    await assert.rejects(client.cloud(saved, poll), err => expected.test(err.message) && !err.message.includes(token));
  }
  assert.ok(seen.every(req => req.path.startsWith('/jschedule/')), 'redirects stay unopened');
});
