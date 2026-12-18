const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const JSZip = require('jszip');
const { parseCapwatchZip, downloadCapwatch, CapwatchAuthError, blankColumn, parseCapwatchDownloadDate } = require('../dist/main/capwatch');
const { createStore } = require('../dist/main/store');
const { createSync } = require('../dist/main/sync');

// Synthetic data only: this repo is public.
const zipOf = async (files) => {
  const zip = new JSZip();
  for (const [name, text] of Object.entries(files)) zip.file(name, text);
  return zip.generateAsync({ type: 'uint8array' });
};
const goodZip = () => zipOf({
  'Member.txt': 'CAPID,SSN,NameLast\r\n"100000","123-45-6789","Doe, Jr"\r\n',
  'Organization.txt': 'ORGID\r\n"1"\r\n',
  'MbrAchievements.txt': 'CAPID\r\n',
  'CadetDutyPositions.txt': 'CAPID\r\n',
  'DownLoadDate.txt': 'DownLoadDate\r\n"12/09/2026 7:10:03 AM"\r\n',
  'MbrAddresses.txt': 'ignored',
});

const vault = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from(s).reverse(),
  decryptString: (b) => Buffer.from(b).reverse().toString(),
};

test('maps files by exact name and reads the download date', async () => {
  const payload = await parseCapwatchZip(await goodZip(), 'test');
  assert.deepEqual(Object.keys(payload.data).sort(), ['cadetDuty', 'esMbrAchievements', 'members', 'organization']);
  assert.equal(new Date(payload.meta.lastUpdated).getFullYear(), 2026);
});

test('SSNs are blanked without disturbing quoted commas', async () => {
  const { data } = await parseCapwatchZip(await goodZip(), 'test');
  assert.ok(!data.members.includes('123-45-6789'));
  assert.ok(data.members.includes('"100000",,"Doe, Jr"'));
  assert.equal(blankColumn('A,B\n1,2', 'SSN'), 'A,B\n1,2');
});

test('rejects junk and incomplete exports', async () => {
  await assert.rejects(parseCapwatchZip(new Uint8Array([1, 2, 3]), 'x'), /not a CAPWATCH ZIP/);
  await assert.rejects(parseCapwatchZip(await zipOf({ 'Member.txt': 'CAPID' }), 'x'), /missing Organization/);
});

test('download sends basic auth and never retries a rejected login', async () => {
  let calls = 0;
  const fetchImpl = async (url, init) => {
    calls++;
    assert.match(url, /ORGID=42&unitOnly=0$/);
    assert.equal(init.headers.Authorization, `Basic ${Buffer.from('u:p').toString('base64')}`);
    return new Response('', { status: 401 });
  };
  await assert.rejects(downloadCapwatch({ orgId: '42', username: 'u', password: 'p', fetchImpl }), CapwatchAuthError);
  assert.equal(calls, 1);
});

test('download retries server errors', async () => {
  let calls = 0;
  const fetchImpl = async () => (++calls < 3 ? new Response('', { status: 500 }) : new Response('ok'));
  const bytes = await downloadCapwatch({ orgId: '1', username: 'u', password: 'p', fetchImpl, retryDelayMs: 0 });
  assert.equal(Buffer.from(bytes).toString(), 'ok');
});

const setup = (download) => {
  const store = createStore(mkdtempSync(join(tmpdir(), 'hub-')), vault);
  let updates = 0;
  const sync = createSync({ store, download, onStatus: () => {}, onData: () => updates++ });
  return { store, sync, updates: () => updates };
};

test('startup sync downloads once credentials exist, and concurrent calls share it', async () => {
  let downloads = 0;
  const { store, sync, updates } = setup(async () => { downloads++; return goodZip(); });
  assert.equal((await sync.onStartup()).state, 'unconfigured');
  store.saveSettings({ orgId: '1' });
  store.saveCredentials({ username: 'u', password: 'p' });
  await Promise.all([sync.onStartup(), sync.now()]);
  assert.equal(downloads, 1);
  assert.equal(updates(), 1);
  assert.ok(store.payload().data.members);
});

test('a failed sync keeps the previous data, and a rejected login pauses auto-sync', async () => {
  let downloads = 0;
  let next = goodZip;
  const { store, sync } = setup(async () => { downloads++; return next(); });
  store.saveSettings({ orgId: '1' });
  store.saveCredentials({ username: 'u', password: 'p' });
  await sync.now();
  next = async () => { throw new CapwatchAuthError('rejected'); };
  assert.equal((await sync.now()).state, 'error');
  assert.ok(store.payload().data.members);
  assert.match((await sync.onStartup()).message, /paused/);
  assert.equal(downloads, 2);
});

test('DownLoadDate is read as US Central time, not the time zone of this computer', () => {
  // winter (CST, UTC-6) and summer (CDT, UTC-5)
  assert.equal(parseCapwatchDownloadDate('12/17/2026 6:40:00 PM').toISOString(), '2026-12-18T00:40:00.000Z');
  assert.equal(parseCapwatchDownloadDate('07/01/2026 1:00:00 PM').toISOString(), '2026-07-01T18:00:00.000Z');
  // noon and midnight
  assert.equal(parseCapwatchDownloadDate('12/17/2026 12:05:08 PM').toISOString(), '2026-12-17T18:05:08.000Z');
  assert.equal(parseCapwatchDownloadDate('12/17/2026 12:05:08 AM').toISOString(), '2026-12-17T06:05:08.000Z');
  // the hour daylight saving starts (2026-03-08 2:00 AM does not exist; 3:30 AM CDT is 08:30Z)
  assert.equal(parseCapwatchDownloadDate('03/08/2026 3:30:00 AM').toISOString(), '2026-03-08T08:30:00.000Z');
  assert.equal(parseCapwatchDownloadDate('not a date'), null);
});

test('the sync time from a ZIP is the Central download time as an instant', async () => {
  const payload = await parseCapwatchZip(await goodZip(), 'test');
  assert.equal(payload.meta.lastUpdated, '2026-12-09T13:10:03.000Z'); // 7:10:03 AM Central
});
