// The qualification rules live in the shared HTML files; compile and run them as the app does.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const Babel = require('@babel/standalone');

const context = vm.createContext({ console, window: {} });
for (const file of ['ConfigConstants', 'UtilsCadetHelpers', 'UtilsDueDates', 'UtilsScorecard', 'ServicesESDataService', 'ServicesESUnitAnalysisService']) {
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

// Upcoming due dates and training progress
const today = new Date(2026, 5, 1);
const person = (CAPID, extra = {}) => ({ CAPID, NameFirst: 'A', NameLast: `N${CAPID}`, Type: 'SENIOR', Rank: 'Maj', ...extra });
const dueItems = (args) => context.buildDueDateItems({ today, ...args });

test('due dates: membership, ES, Cadet Protection and TLC are listed soonest first, beyond 90 days dropped', () => {
  const seniors = [person('1', { Expiration: '06/20/2026' }), person('2', { Expiration: '12/01/2026' }), person('3', { Expiration: '05/20/2026' })];
  const items = dueItems({
    seniors,
    esExpiring: [{ capid: '1', name: 'A N1', qualification: 'GTM3', expiration: '06/10/2026' }],
    getCadetProtectionStatus: (m) => m.CAPID === '2' ? { requiredCourses: [{ status: 'missing', label: 'Basic' }] } : { requiredCourses: [{ status: 'due-soon', label: 'Basic', expirationDate: new Date(2026, 5, 30) }] },
    getTlcStatus: (m) => m.CAPID === '1' ? { course: 'TLC Basic', expirationDate: new Date(2026, 6, 15) } : null
  });
  const summary = Array.from(items, (i) => `${i.capid}:${i.category}:${i.severity}`);
  assert.deepEqual(summary, [
    '2:cadet-protection:overdue',
    '3:membership:overdue',
    '1:es:critical',
    '1:membership:critical',
    '1:cadet-protection:critical',
    '3:cadet-protection:critical',
    '1:tlc:warning'
  ]);
  assert.ok(!items.some((i) => i.capid === '2' && i.category === 'membership'), 'Dec expiration is outside the window');
  assert.equal(items.find((i) => i.capid === '3' && i.category === 'membership').daysUntil, -12);
});

test('due dates: cadets get time-in-grade and birthday milestones', () => {
  const cadet = person('9', { Type: 'CADET', DOB: '07/01/2008', Expiration: '12/31/9999', nextAchievement: 5, promotionStatus: { status: 'TIME_PENDING' }, timeInGrade: { eligibleDate: 'Jun 20, 2026' } });
  const items = dueItems({ cadets: [cadet] });
  assert.deepEqual(Array.from(items, (i) => i.label), ['Time in grade met for achievement 5', 'Turns 18: annual Cadet Protection begins']);
});

test('progress groups sort cadets by readiness and seniors by level state', () => {
  const cadets = [
    person('1', { Type: 'CADET', nextAchievement: 3, promotionStatus: { status: 'READY' } }),
    person('2', { Type: 'CADET', nextAchievement: 4, promotionStatus: { status: 'TIME_PENDING', message: '5 days until eligible' } })
  ];
  const seniors = [person('3', { levelsProgress: { L1: { status: 'completed' }, L2P1: { status: 'ready' }, L3: { status: 'in-progress', percent: 40 } } })];
  const groups = Object.fromEntries(context.buildProgressGroups({ seniors, cadets }).map((g) => [g.id, g.members.length]));
  assert.deepEqual([groups['cadet-ready'], groups['cadet-time'], groups['senior-ready'], groups['senior-progress']], [1, 1, 1, 1]);
});

// Scorecard
const sc = (data, extra = {}) => context.buildScorecard({
  data, orgIds: ['1'], year: 2026, today: new Date(2026, 5, 15), unitLabel: (id) => `RI-00${id}`, ...extra
});
const member = (CAPID, Type, extra = {}) => ({ CAPID, Type, ORGID: '1', MbrStatus: 'ACTIVE', Joined: '01/01/2020', Expiration: '12/31/2030', ...extra });
const section = (card, id) => card.sections.find((x) => x.id === id);
const row = (card, id, label) => Array.from(section(card, id).rows.find((r) => r.label === label).cells);

test('scorecard membership is rebuilt from join and expiration dates, and stops at the current month', () => {
  const data = { members: [
    member('1', 'SENIOR'),
    member('2', 'SENIOR', { Joined: '03/10/2026' }),
    member('3', 'CADET', { MbrStatus: 'EXPIRED', Expiration: '02/15/2026' })
  ] };
  const card = sc(data);
  assert.deepEqual(row(card, 'membership-overall', 'Seniors').slice(0, 7), [1, 1, 2, 2, 2, 2, null]);
  assert.deepEqual(row(card, 'membership-overall', 'Cadets').slice(0, 4), [1, 0, 0, 0]);
});

test('scorecard prefers the month-end counts CAP published', () => {
  const data = { members: [member('1', 'SENIOR')], orgStats: [{ ORGID: '1', MbrType: 'SENIOR', CntType: 'TOTAL   ', Quantity: '40', CntDate: '01/31/2026' }] };
  assert.equal(row(sc(data), 'membership-seniors', 'RI-001')[0], 40);
  assert.equal(row(sc(data), 'membership-seniors', 'RI-001')[1], 1);
});

test('scorecard Yeager is the share of seniors holding it as of each month', () => {
  const data = { members: [member('1', 'SENIOR'), member('2', 'SENIOR')], seniorAwards: [{ CAPID: '1', Award: 'YEAGER', Completed: '02/20/2026' }] };
  assert.deepEqual(row(sc(data), 'yeager', 'RI-001').slice(0, 3), [0, 50, 50]);
});

test('scorecard Master Ratings counts Aerospace Master holders from their completion date', () => {
  const data = { members: [member('1', 'SENIOR')], tracks: [{ CAPID: '1', Track: 'AEROSPACE', TrackLevel: 'MASTER', Completed: '03/05/2026' }] };
  assert.deepEqual(row(sc(data), 'master', 'RI-001').slice(0, 4), [0, 0, 1, 1]);
});

test('scorecard ES counts use the qualification dates, not just current status', () => {
  const data = { members: [member('1', 'SENIOR')], esMbrAchievements: [
    { CAPID: '1', AchvID: '68', Status: 'ACTIVE', Completed: '04/01/2026', Expiration: '01/01/1900' },
    { CAPID: '1', AchvID: '67', Status: 'EXPIRED', Completed: '01/01/2024', Expiration: '03/15/2026' }
  ] };
  const card = sc(data);
  assert.deepEqual(row(card, 'es-quals', 'GBD').slice(0, 5), [0, 0, 0, 1, 1]);
  assert.deepEqual(row(card, 'es-quals', 'AOBD').slice(0, 5), [1, 1, 0, 0, 0]);
});

test('scorecard safety participation is members with a briefing that month', () => {
  const data = { members: [member('1', 'SENIOR'), member('2', 'CADET')], safetyMonthly: [{ CAPID: '1', DateCompleted: '03/12/2026' }] };
  assert.deepEqual(row(sc(data), 'safety', 'RI-001').slice(0, 4), [0, 0, 50, 0]);
});

test('scorecard keeps current-only measures for later months', () => {
  const data = { members: [member('1', 'SENIOR')] };
  const live = { cadetProtectionExpired: () => true };
  const first = sc(data, { live, today: new Date(2026, 5, 15) });
  assert.equal(row(first, 'cpp-expired', 'RI-001')[5], 1);
  const saved = JSON.parse(JSON.stringify(first.snapshotsToSave));
  const later = sc(data, { live, today: new Date(2026, 6, 15), snapshots: saved });
  assert.deepEqual(row(later, 'cpp-expired', 'RI-001').slice(4, 8), [null, 1, 1, null]);
});

test('scorecard exports to CSV with quoting', () => {
  const csv = context.scorecardCsv([{ title: 'A, B', columns: ['Jan'], rows: [{ label: 'RI-001', cells: [3] }, { label: 'x', cells: [null] }] }]);
  assert.equal(csv, '"A, B"\n"","Jan"\n"RI-001","3"\n"x",""\n');
});
