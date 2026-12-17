// The qualification rules live in the shared HTML files; compile and run them as the app does.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const Babel = require('@babel/standalone');

const context = vm.createContext({ console, window: {} });
for (const file of ['ConfigConstants', 'UtilsCadetHelpers', 'ServicesESDataService', 'ServicesESUnitAnalysisService']) {
  const code = [...readFileSync(`${file}.html`, 'utf8').matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');
  vm.runInContext(Babel.transform(code, { presets: ['env'] }).code, context);
}

const day = (s) => new Date(`${s}T12:00:00`);
const dates = (basic, advanced) => context.resolveCadetProtectionDates(basic.map(day), advanced.map(day));

test('a later Advanced course renews Basic', () => {
  const result = dates(['2025-01-10'], ['2026-03-01']);
  assert.equal(result.basic.getTime(), day('2026-03-01').getTime());
  assert.equal(result.basicRenewedByAdvanced, true);
});

test('a later Basic renewal resets Basic, and leaves Advanced alone', () => {
  const result = dates(['2025-01-10', '2026-05-05'], ['2026-03-01']);
  assert.equal(result.basic.getTime(), day('2026-05-05').getTime());
  assert.equal(result.advanced.getTime(), day('2026-03-01').getTime());
  assert.equal(result.basicRenewedByAdvanced, false);
});

test('Advanced alone satisfies Basic; no courses means none', () => {
  assert.equal(dates([], ['2026-03-01']).basic.getTime(), day('2026-03-01').getTime());
  assert.equal(dates([], []).basic, null);
});

// Planning Section Chief (64) lists AOBD (67) and GBD (68) as separate prerequisite rows.
const psc = (held) => {
  const names = { 55: 'MS', 64: 'PSC', 67: 'AOBD', 68: 'GBD', 70: 'GTM3', 71: 'UDF', 180: 'IS-800' };
  const config = {
    esAchievements: Object.entries(names).map(([AchvID, Achv]) => ({ AchvID, Achv })),
    esAchvStepAchv: ['67', '68', '180'].map((OrigAchvID) => ({ AchvID: '64', OrigAchvID })),
  };
  const data = { esMbrAchievements: held.map((AchvID) => ({ CAPID: '1', AchvID, Status: 'ACTIVE' })) };
  const service = context.createESDataService(config, data);
  return service.checkESQualificationEligibility('64', { CAPID: '1', Type: 'SENIOR', DOB: '01/01/1980' });
};

test('PSC accepts AOBD without GBD, and GBD without AOBD', () => {
  assert.equal(psc(['67', '70', '180']).eligible, true);
  assert.equal(psc(['68', '55', '180']).eligible, true);
});

test('PSC still needs one of AOBD/GBD, the other prerequisites and cross-training', () => {
  assert.deepEqual([...psc(['180']).reasons], ['One of: AOBD OR GBD']);
  assert.deepEqual([...psc(['67', '70']).reasons], ['IS-800']);
  assert.deepEqual([...psc(['67', '180']).reasons], ['Cross-training requirement']);
});

test('the installer version matches the version the app displays', () => {
  const shown = readFileSync('ConfigConstants.html', 'utf8').match(/APP_VERSION = '([^']+)'/)[1];
  assert.equal(require('../package.json').version, shown);
});

test('Field Operations counts each GTM once, however many levels they hold', () => {
  const config = { esAchievements: [] };
  const held = { 1: ['69', '70', '126', '127'], 2: ['70', '126'], 3: ['70'], 4: ['71'] };
  const data = {
    members: Object.keys(held).map((CAPID) => ({ CAPID, ORGID: '9', MbrStatus: 'ACTIVE', Type: 'SENIOR', NameFirst: 'A', NameLast: CAPID })),
    esMbrAchievements: Object.entries(held).flatMap(([CAPID, ids]) => ids.map((AchvID) => ({ CAPID, AchvID, Status: 'ACTIVE' }))),
  };
  const fieldOps = context.createESUnitAnalysisService(config, data, context.createESDataService(config, data)).analyzeUnit('9').teams.fieldOps;
  assert.equal(fieldOps.positionCounts.GTM, 3);
  assert.equal(fieldOps.positionCounts.GTM3, 3);
  assert.equal(fieldOps.positionCounts.GTM1, 1);
});
