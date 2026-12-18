// The qualification rules live in the shared HTML files; compile and run them as the app does.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const Babel = require('@babel/standalone');

const context = vm.createContext({ console, window: {} });
for (const file of ['ConfigConstants', 'UtilsDataParsing', 'UtilsCadetHelpers', 'UtilsDueDates', 'UtilsInsights', 'UtilsOperations', 'UtilsScorecard', 'UtilsSpecialtyTracks', 'UtilsDashboardSort', 'ServicesESDataService', 'ServicesESUnitAnalysisService']) {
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
  assert.deepEqual(row(card, 'es-base', 'GBD').slice(0, 5), [0, 0, 0, 1, 1]);
  assert.deepEqual(row(card, 'es-base', 'AOBD').slice(0, 5), [1, 1, 0, 0, 0]);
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

// Insights and operations
const today2 = new Date(2026, 5, 15);
const base = { unitLabel: (id) => `RI-00${id}`, orgIds: ['1', '2'], today: today2 };
const cdt = (CAPID, extra = {}) => ({ CAPID, Type: 'CADET', ORGID: '1', MbrStatus: 'ACTIVE', NameLast: `L${CAPID}`, NameFirst: 'F', Joined: '01/01/2025', ...extra });
const arr = (x) => Array.from(x);

test('fitness: classifies each cadet by their latest test and names the failed events', () => {
  const data = { members: [cdt('1'), cdt('2'), cdt('3'), cdt('4')], cadetHFZ: [
    { CAPID: '1', DateTaken: '05/01/2026', IsPassed: 'True' },
    { CAPID: '2', DateTaken: '11/01/2025', IsPassed: 'True' },
    { CAPID: '4', DateTaken: '04/01/2026', IsPassed: 'False', PacerRun: 'n/a', CurlUp: 'n/a', PushUp: 'n/a', SitAndReach: 'n/a' },
    { CAPID: '3', DateTaken: '03/01/2026', IsPassed: 'False', PushUp: '10', PushUpPassed: '0', CurlUp: '40', CurlUpPassed: '1', MileRun: 'n/a', SitAndReach: '5', SitAndReachWaiver: '1' },
    { CAPID: '3', DateTaken: '01/01/2025', IsPassed: 'True' }
  ] };
  const r = context.buildFitness({ data, ...base });
  assert.deepEqual(arr(r.people.map((p) => `${p.capid}:${p.status}`)), ['3:failed', '4:never', '2:stale', '1:current']);
  assert.deepEqual(arr(r.people[0].failedEvents), ['Push-up']);
  assert.equal(r.units[0].currentPct, 25);
});

test('activities: finds cadets without an encampment and counts activity types by year', () => {
  const data = { members: [cdt('1'), cdt('2', { Joined: '01/01/2023' })], cadetActivities: [
    { CAPID: '1', Type: 'ENCAMP', Completed: '07/20/2025' }, { CAPID: '1', Type: 'NFAP', Completed: '07/01/2026' }
  ] };
  const r = context.buildActivities({ data, ...base });
  assert.deepEqual(arr(r.withoutEncampment.map((c) => c.capid)), ['2']);
  assert.equal(r.units[0].pct, 50);
  assert.deepEqual(arr(r.years), [2025, 2026]);
});

test('retention: estimates members lost from start + gained - end', () => {
  const rows = [
    ['TOTAL', '12/31/2024', 100], ['TOTAL', '12/31/2025', 95], ['NEW', '03/31/2025', 10], ['REJOIN', '06/30/2025', 2]
  ].map(([CntType, CntDate, Quantity]) => ({ ORGID: '1', MbrType: 'CADET', CntType, CntDate, Quantity }));
  const r = context.buildRetention({ data: { orgStats: rows }, ...base, yearsBack: 2 });
  const y = r.total.years[1];
  assert.deepEqual([y.year, y.start, y.end, y.gained, y.lost, y.retention], [2025, 100, 95, 12, 17, 83]);
});

test('attendance: unit rate ignores excused absences and flags unexcused streaks', () => {
  const meetings = [1, 2, 3, 4].map((n) => ({ AttendanceLogID: String(n), ORGID: '1', MemberType: 'ALL', StartDate: `0${n}/10/2026 6:30:00 PM` }));
  const at = (id, CAPID, Present, Excused = 'False') => ({ AttendanceLogID: String(id), CAPID, Present, Excused });
  const data = { members: [cdt('1'), cdt('2')], attendanceMeetings: meetings, attendanceAttendees: [
    at(1, '1', 'True'), at(2, '1', 'False'), at(3, '1', 'False'), at(4, '1', 'False'),
    at(1, '2', 'True'), at(2, '2', 'True'), at(3, '2', 'False', 'True'), at(4, '2', 'True')
  ] };
  const r = context.buildAttendance({ data, ...base });
  assert.equal(r.units[0].rate, 57.1);
  assert.deepEqual(arr(r.atRisk.map((m) => [m.capid, m.streak])).flat(), ['1', 3]);
});

test('transfers: counts approved moves in and out of each unit', () => {
  const t = (CAPID, from, to, Status = 'Approved') => ({ CAPID, FromORGID: from, ToORGID: to, TransferDate: '03/01/2026', Status });
  const r = context.buildTransfers({ data: { members: [cdt('1')], transfers: [t('1', '9', '1'), t('2', '1', '2'), t('3', '1', '2', 'Rejected')] }, ...base });
  assert.deepEqual(arr(r.units.map((u) => `${u.orgId}:${u.in}/${u.out}`)), ['1:1/1', '2:1/0']);
});

test('commanders: reports missing commanders and tenure', () => {
  const data = { members: [cdt('1'), cdt('2', { ORGID: '2' })], commanders: [{ ORGID: '1', CAPID: '9', DateAsg: '01/15/2026', NameLast: 'C', NameFirst: 'D', Rank: 'Maj' }] };
  const r = context.buildCommanders({ data, ...base });
  assert.equal(r.missing, 1);
  assert.equal(r.rows[0].tenureMonths, 4);
});

test('fleet: finds last mileage report and the last oil change', () => {
  const data = { vehicles: [{ cap_id: '38001', ORGID: '1', yr_mfgr: '2012', make: 'FORD', veh_type: 'Van', odometer: '100' }],
    vehicleUsage: [{ cap_id: '38001     ', UsageDate: '05/05/2026', Odometer: '500', TotalMiles: '40' }, { cap_id: '38001', UsageDate: '01/05/2026', Odometer: '450', TotalMiles: '30' }],
    vehicleMaintenance: [{ cap_id: '38001', DateOfMaint: '02/01/2026', Remarks: 'Oil Change', PartsList: '', Cost: '50' }],
    equipment: [{ ORGID: '1', noun: 'Radio', status: 'Active' }, { ORGID: '1', noun: 'Radio', status: 'Report of Survey In Prog' }] };
  const r = context.buildFleet({ data, ...base });
  assert.deepEqual([r.vehicles[0].odometer, r.vehicles[0].miles12m, r.vehicles[0].daysSinceReport], [500, 70, 41]);
  assert.equal(r.vehicles[0].lastOilChange.getMonth(), 1);
  assert.equal(r.equipment.flagged.length, 1);
});

test('safety and currency: monthly briefing participation and 90-day takeoff/landing counts', () => {
  const to = (CAPID, Type, d) => ({ CAPID, Type, TimeofDay: 'Day', TOLDate: d });
  const data = { members: [{ ...cdt('1'), Type: 'SENIOR' }, { ...cdt('2'), Type: 'SENIOR' }],
    safetyMonthly: [{ CAPID: '1', DateCompleted: '06/02/2026' }, { CAPID: '2', DateCompleted: '01/01/2026' }],
    memberCurrency: [...[1, 2, 3].flatMap((i) => [to('1', 'TO', `05/0${i}/2026`), to('1', 'LNDG', `05/0${i}/2026`)]), to('2', 'TO', '01/01/2026')] };
  const r = context.buildSafetyAndCurrency({ data, ...base });
  assert.deepEqual(arr(r.overdue.map((m) => m.capid)), ['2']);
  assert.equal(r.units[0].monthPct, 50);
  assert.equal(r.currency.length, 1);
  assert.equal(r.currency[0].dayCurrent, true);
});

test('scorecard lists every ES qualification the dashboards count, once, with names from the config', () => {
  const config = { esAchievements: [{ AchvID: '57', Achv: 'MP - SAR/DR Mission Pilot' }, { AchvID: '55', Achv: 'MS - Mission Scanner' }] };
  const card = sc({ members: [member('1', 'SENIOR')] }, { config });
  const labels = Array.from(card.sections.filter((x) => x.id.startsWith('es-') && x.id !== 'es-other').flatMap((x) => x.rows.map((r) => r.label)));
  assert.ok(labels.includes('MP - SAR/DR Mission Pilot') && labels.includes('MS - Mission Scanner'));
  assert.ok(['GTL', 'GTM1', 'GTM2', 'GTM3', 'UDF', 'TMP', 'UASMP', 'UAST', 'LO', 'IC3', 'IC2', 'IC1', 'PSC'].every((c) => labels.some((l) => l.startsWith(c))), 'every counted position has a row');
  assert.equal(new Set(labels).size, labels.length, 'no position is listed twice');
  assert.equal(labels.filter((l) => l.startsWith('GBD')).length, 1);
  const baseLabels = Array.from(card.sections.find((x) => x.id === 'es-base').rows.map((r) => r.label));
  assert.ok(baseLabels.includes('GBD') && baseLabels.includes('AOBD'), 'GBD and AOBD are under Mission Base');
});

test('scorecard: first achievement within 8 weeks counts only cadets whose 8 weeks are up', () => {
  const data = { members: [
    member('1', 'CADET', { Joined: '01/05/2026' }), member('2', 'CADET', { Joined: '01/05/2026' }), member('3', 'CADET', { Joined: '05/20/2026' })
  ], cadetAchvAprs: [
    { CAPID: '1', CadetAchvID: '1', Status: 'APR', DateMod: '02/20/2026' },
    { CAPID: '2', CadetAchvID: '1', Status: 'APR', DateMod: '04/01/2026' },
    { CAPID: '3', CadetAchvID: '1', Status: 'APR', DateMod: '05/25/2026' }
  ] };
  const cells = row(sc(data), 'cadet-curry', 'RI-001');
  assert.deepEqual([cells[0], cells[1], cells[2], cells[5]], [null, null, 50, 50]); // cadet 3's 8 weeks are not up yet in June
});

test('units numbered 000 are removed from every table, and their children are re-parented', () => {
  const raw = {
    organization: [{ ORGID: '1', Unit: '001', NextLevel: '9' }, { ORGID: '2', Unit: '000', NextLevel: '1' }, { ORGID: '3', Unit: '034', NextLevel: '2' }],
    members: [{ CAPID: 'a', ORGID: '1' }, { CAPID: 'b', ORGID: '2' }], duty: [{ CAPID: 'a', ORGID: '2' }, { CAPID: 'a', ORGID: '1' }], orgStats: [{ ORGID: '2' }]
  };
  context.dropExcludedUnits(raw);
  assert.deepEqual(Array.from(raw.members.map((m) => m.CAPID)), ['a']);
  assert.equal(raw.duty.length, 1);
  assert.equal(raw.orgStats.length, 0);
  assert.deepEqual(Array.from(raw.organization.map((o) => `${o.ORGID}>${o.NextLevel}`)), ['1>9', '3>1']);
});

// Skills Evaluators: appointed (an active "Skills Evaluator: X" task) vs eligible (SET + qualification held 1+ year)
const seService = (achievements, tasks = []) => context.createESDataService(
  { esAchievements: [
      { AchvID: '68', Achv: 'GBD - Ground Branch Director', FunctionalArea: 'OPS-Emergency_Services' },
      { AchvID: '70', Achv: 'GTM3 - Ground Team Member Level 3', FunctionalArea: 'OPS-Emergency_Services' },
      { AchvID: '71', Achv: 'UDF - Urban Direction Finding Team', FunctionalArea: 'OPS-Emergency_Services' },
      { AchvID: '257', Achv: 'UASMP - sUAS Mission Pilot', FunctionalArea: 'OPS-Emergency_Services' },
      { AchvID: '69', Achv: 'GTL - Ground Team Leader', FunctionalArea: 'OPS-Emergency_Services' },
      { AchvID: '124', Achv: 'SET - Skills Evaluator Training', FunctionalArea: 'OPS-Emergency_Services' }],
    esAchvStepAchv: [{ AchvID: '69', OrigAchvID: '70' }],
    esTasks: [{ TaskID: '1484', TaskName: 'Skills Evaluator: UASMP - sUAS Mission Pilot' }, { TaskID: '1168', TaskName: 'Skills Evaluator: UDF - Urban Direction Finding Team' }] },
  { esMbrAchievements: achievements, esMbrTasks: tasks, duty: [] });
const qual = (AchvID, OriginallyAccomplished, Completed, Status = 'ACTIVE') => ({ CAPID: '1', AchvID, Status, OriginallyAccomplished, Completed, Expiration: '01/01/2999' });
const level = (svc, id, area = 'OPS-Emergency_Services', status = 'ACTIVE') => svc.getSkillsEvaluatorLevel('1', { AchvID: id, Status: status }, area);

test('skills evaluator: appointed beats eligible, and eligibility uses the date the qualification was first earned', () => {
  const recent = new Date(); recent.setMonth(recent.getMonth() - 3);
  const fresh = `${recent.getMonth() + 1}/${recent.getDate()}/${recent.getFullYear()}`;
  const svc = seService([
    qual('124', '01/23/2003', fresh), qual('68', '05/21/2006', '12/11/2025'),
    qual('71', '04/11/2008', fresh),                 // renewed recently, first earned long ago
    qual('70', fresh, fresh),                         // only just earned
    qual('257', fresh, fresh)                         // new, but appointed
  ], [{ CAPID: '1', TaskID: '1484', Status: 'ACTIVE', Expiration: '01/01/1900' }]);
  assert.deepEqual([level(svc, '68'), level(svc, '71'), level(svc, '70'), level(svc, '257')], ['eligible', 'eligible', null, 'appointed']);
});

test('skills evaluator: no SET means nobody is merely eligible, and lapsed appointments do not count', () => {
  const noSet = seService([qual('68', '05/21/2006', '12/11/2025')]);
  assert.equal(level(noSet, '68'), null);
  const lapsed = seService([qual('257', '01/01/2020', '01/01/2020'), qual('124', '01/01/2020', '01/01/2020')], [{ CAPID: '1', TaskID: '1484', Status: 'ACTIVE', Expiration: '01/01/2021' }]);
  assert.equal(level(lapsed, '257'), 'eligible');
  const expiredQual = seService([qual('257', '01/01/2020', '01/01/2020', 'EXPIRED')], [{ CAPID: '1', TaskID: '1484', Status: 'ACTIVE', Expiration: '01/01/1900' }]);
  assert.equal(level(expiredQual, '257', undefined, 'EXPIRED'), null);
  assert.equal(level(noSet, '68', 'Communications') , null);
});

test('skills evaluator: holding a higher qualification that requires it counts toward how long a qualification has been held', () => {
  const recent = new Date(); recent.setMonth(recent.getMonth() - 3);
  const fresh = `${recent.getMonth() + 1}/${recent.getDate()}/${recent.getFullYear()}`;
  // GTM3 only has a recent record, but the member earned GTL (which requires GTM3) in 2007, since expired
  const svc = seService([qual('124', '01/23/2003', fresh), qual('70', fresh, fresh), qual('69', '10/16/2004', '02/11/2007', 'EXPIRED')]);
  assert.equal(level(svc, '70'), 'eligible');
  // A GTL still in training was never earned, so it proves nothing
  const training = seService([qual('124', '01/23/2003', fresh), qual('70', fresh, fresh), qual('69', '01/10/2020', '01/10/2020', 'TRAINING')]);
  assert.equal(level(training, '70'), null);
});

test('a track named with an OFFICER suffix still matches the track its duty maps to', () => {
  assert.equal(context.trackMatchesRequired('RECRUITING AND RETENTION OFFICER', context.DUTY_TO_TRACK_MAP['RECRUITING OFFICER']), true);
  assert.equal(context.trackMatchesRequired('INFORMATION TECHNOLOGY OFFICER', context.DUTY_TO_TRACK_MAP['INFORMATION TECHNOLOGIES OFFICER']), true);
  assert.equal(context.trackMatchesRequired('SAFETY', context.DUTY_TO_TRACK_MAP['FINANCE OFFICER']), false);
  assert.equal(context.trackMatchesRequired('SAFETY', undefined), false);
  assert.equal(context.DUTY_TO_TRACK_MAP['DIRECTOR OF RECRUITING'], 'RECRUITING AND RETENTION');
});

test('safety currency: briefed this month is current, otherwise due or late', () => {
  const today = day('2026-12-17');
  const index = context.buildSafetyIndex([
    { CAPID: '1', DateCompleted: '12/03/2026' },
    { CAPID: '2', DateCompleted: '11/20/2026' },
    { CAPID: '2', DateCompleted: '08/01/2026' },
    { CAPID: '3', DateCompleted: '07/01/2026' },
    { CAPID: '4', DateCompleted: '12/30/2026' }, // future-dated, ignored
  ], today);
  assert.equal(context.safetyStatusFor(index, '1', today).state, 'current');
  assert.equal(context.safetyStatusFor(index, '2', today).state, 'due');
  assert.equal(context.safetyStatusFor(index, '3', today).state, 'late');
  assert.equal(context.safetyStatusFor(index, '4', today).state, 'late');
  assert.equal(context.safetyStatusFor(index, '9', today).last, null);
});

test('commander term: a 3-year term is over, ending within 6 months, or ok', () => {
  const today = day('2026-12-17');
  assert.equal(context.commanderTermInfo(day('2023-12-01'), today).termStatus, 'over');
  assert.equal(context.commanderTermInfo(day('2024-03-01'), today).termStatus, 'ending'); // ends 2027-03-01
  assert.equal(context.commanderTermInfo(day('2025-06-01'), today).termStatus, 'ok');
  assert.equal(context.commanderTermInfo(null, today).termStatus, null);
  assert.equal(context.commanderTermInfo(day('2024-03-01'), today).termEnds.getFullYear(), 2027);
});

test('commander term: lookup is per person and unit, and rolls into the unit list', () => {
  const today = day('2026-12-17');
  const commanders = [{ ORGID: '5', CAPID: '100', DateAsg: '03/01/2024', NameLast: 'A', NameFirst: 'B', Rank: 'Maj' }];
  assert.equal(context.commanderTermFor(commanders, '100', '5', today).termStatus, 'ending');
  assert.equal(context.commanderTermFor(commanders, '100', '6', today), null);
  assert.equal(context.commanderTermFor(commanders, '101', '5', today), null);
  const data = { members: [{ CAPID: '100', ORGID: '5', MbrStatus: 'ACTIVE', Type: 'SENIOR' }], commanders };
  const r = context.buildCommanders({ data, orgIds: ['5'], unitLabel: (id) => `U${id}`, today });
  assert.equal(r.endingSoon, 1);
  assert.equal(r.pastTerm, 0);
  assert.equal(r.changeovers.length, 1);
});

test('member attendance: rates skip excused absences, newest first, future meetings ignored', () => {
  const today = day('2026-12-17');
  const data = {
    attendanceMeetings: [
      { AttendanceLogID: '1', ORGID: '5', StartDate: '12/10/2026 7:00:00 PM', Topics: 'A' },
      { AttendanceLogID: '2', ORGID: '5', StartDate: '12/03/2026 7:00:00 PM', Topics: 'B' },
      { AttendanceLogID: '3', ORGID: '5', StartDate: '11/26/2026 7:00:00 PM', Topics: 'C' },
      { AttendanceLogID: '4', ORGID: '5', StartDate: '11/19/2026 7:00:00 PM', Topics: 'D' },
      { AttendanceLogID: '5', ORGID: '5', StartDate: '12/24/2026 7:00:00 PM', Topics: 'future' },
    ],
    attendanceAttendees: ['1', '2', '3', '4', '5'].map((id, i) => ({
      AttendanceLogID: id, CAPID: '100',
      Present: ['False', 'False', 'False', 'True', 'True'][i], Excused: ['False', 'True', 'False', 'False', 'False'][i], Uniform: 'True'
    })).concat([{ AttendanceLogID: '1', CAPID: '200', Present: 'True', Excused: 'False', Uniform: 'True' }])
  };
  const a = context.buildMemberAttendance({ data, capid: '100', today });
  assert.equal(a.log.length, 4);
  assert.equal(a.log[0].topic, 'A');
  assert.equal(a.counted, 3);          // the excused meeting is left out
  assert.equal(a.present, 1);
  assert.equal(a.excused, 1);
  assert.equal(a.streak, 2);           // two unexcused absences since the last meeting attended
  assert.equal(a.rate90, 33.3);
  assert.equal(context.buildMemberAttendance({ data, capid: '999', today }).log.length, 0);
});

test('unit location: city, group, group ES officer and nearby units by distance', () => {
  const o = (ORGID, Unit, Type, NextLevel) => ({ ORGID, Region: 'NER', Wing: 'RI', Unit, Type, NextLevel, Name: `Unit ${Unit}` });
  const a = (ORGID, Type, City, Latitude, Longitude, Priority = 'PRIMARY') => ({ ORGID, Type, Priority, City, State: 'RI', Latitude, Longitude });
  const data = {
    organization: [o('1', '001', 'WING', ''), o('2', '010', 'GROUP', '1'), o('3', '011', 'COMPOSITE', '2'), o('4', '012', 'COMPOSITE', '2'), o('5', '013', 'COMPOSITE', '2'), o('6', '014', 'COMPOSITE', '1')],
    orgAddresses: [
      a('3', 'MAIL', 'Mailtown', '0', '0'), a('3', 'MEETING', 'Providence', '41.82', '-71.41'),
      a('4', 'MEETING', 'Cranston', '41.78', '-71.44'),                     // a few miles away
      a('5', 'MEETING', 'Far Away', '35.00', '-80.00'),                     // too far
      a('6', 'MEETING', 'Warwick', '41.70', '-71.46'),                      // ~9 mi, other chain
    ],
    members: [{ CAPID: '9', Rank: 'Maj', NameLast: 'Smith', NameFirst: 'Pat' }],
    duty: [{ CAPID: '9', Duty: 'Emergency Services Officer', Asst: '0', ORGID: '2' }]
  };
  const loc = context.buildUnitLocation({ data, orgId: '3' });
  assert.equal(loc.city, 'Providence');
  assert.equal(loc.group.label, 'NER-RI-010');
  assert.equal(loc.esOfficer.name, 'Maj Smith, Pat');
  assert.deepEqual(Array.from(loc.nearby.map(n => n.label)), ['NER-RI-012', 'NER-RI-014']);
  assert.equal(loc.nearby[1].group, '');             // unit 014 reports to the wing directly
  assert.equal(context.buildUnitLocation({ data, orgId: '999' }), null);
  assert.equal(context.buildUnitLocation({ data: { ...data, orgAddresses: [] }, orgId: '3' }).nearby.length, 0);
});

test('specialty track: rating ladder, next rating and the PD task credit for each', () => {
  const data = {
    tracks: [{ CAPID: '1', Track: 'LOGISTICS', TrackLevel: 'TECHNICIAN', HowComplete: 'Paper', Completed: '04/11/2003', DateMod: '04/11/2003' }],
    memberTasks: [
      { CAPID: '1', TaskID: '281', StatusID: '8', Completed: '04/11/2003' },
      { CAPID: '1', TaskID: '187', StatusID: '26', Completed: '' },
      { CAPID: '2', TaskID: '188', StatusID: '8', Completed: '01/01/2020' }
    ],
    duty: [{ CAPID: '1', Duty: 'Supply Officer', ORGID: '5' }]
  };
  const tasks = [{ TaskID: '281', TaskName: 'Technician Rating in a Specialty Track' }];
  const t = context.buildSpecialtyTrack({ data, tasks, capid: '1', trackName: 'logistics' });
  assert.equal(t.level, 'TECHNICIAN');
  assert.equal(t.next.label, 'Senior');
  assert.equal(t.ladder[0].held, true);
  assert.equal(t.ladder[0].task.status, 'complete');
  assert.equal(t.ladder[0].task.name, 'Technician Rating in a Specialty Track');
  assert.equal(t.ladder[1].task.status, 'pending');      // senior task submitted, not approved
  assert.equal(t.ladder[2].task.status, 'incomplete');   // member 2's master credit isn't member 1's
  assert.equal(t.chooseTrack.status, 'incomplete');
  assert.ok(t.duties.held.includes('Supply Officer'));
  assert.equal(context.buildSpecialtyTrack({ data, tasks, capid: '1', trackName: 'SAFETY' }), null);
});

test('dashboard sort: last name then first name by default, with rank, time in grade and promotion options', () => {
  const m = (CAPID, NameLast, NameFirst, Rank, extra = {}) => ({ CAPID, NameLast, NameFirst, Rank, ...extra });
  const people = [m('3', 'Smith', 'Zed', 'Capt'), m('1', 'smith', 'Amy', 'Maj'), m('2', 'Adams', 'Bo', 'SM'), m('4', 'Smith', 'Amy', '2d Lt')];
  const names = (list) => list.map(x => x.CAPID).join('');
  const byName = context.sortDashboardMembers(people, context.SENIOR_SORT_OPTIONS, context.DEFAULT_DASHBOARD_SORT);
  assert.equal(names(byName), '2143');                       // Adams, then Smith/Amy x2 (CAPID breaks the tie), then Smith/Zed
  assert.equal(names(context.sortDashboardMembers(people, context.SENIOR_SORT_OPTIONS, { key: 'name', dir: 'desc' })), '3412'); // fully reversed: Smith/Zed, Smith/Amy (4 then 1), Adams
  assert.equal(names(context.sortDashboardMembers(people, context.SENIOR_SORT_OPTIONS, { key: 'rank', dir: 'desc' })), '1342'); // Maj, Capt, 2d Lt, SM
  assert.equal(names(context.sortDashboardMembers(people, context.SENIOR_SORT_OPTIONS, { key: 'rank', dir: 'asc' })), '2431');
  const cadets = [
    { CAPID: '1', NameLast: 'B', NameFirst: 'A', currentRank: 'C/Amn', currentAchievement: 1, timeInGrade: { days: 30 }, promotionStatus: { status: 'TIME_PENDING' } },
    { CAPID: '2', NameLast: 'A', NameFirst: 'A', currentRank: 'C/SrA', currentAchievement: 3, timeInGrade: { days: 100 }, promotionStatus: { status: 'READY' } },
    { CAPID: '3', NameLast: 'C', NameFirst: 'A', currentRank: 'CADET', currentAchievement: 0, timeInGrade: { days: 5 }, promotionStatus: { status: 'NOT_READY' } },
  ];
  const co = context.CADET_SORT_OPTIONS;
  assert.equal(names(context.sortDashboardMembers(cadets, co, { key: 'rank', dir: 'desc' })), '213');
  assert.equal(names(context.sortDashboardMembers(cadets, co, { key: 'promotion', dir: 'desc' })), '213');
  assert.equal(names(context.sortDashboardMembers(cadets, co, { key: 'timeInGrade', dir: 'desc' })), '213');
  const original = people.map(x => x.CAPID).join('');
  assert.equal(original, '3124');                              // the input list is left alone
});
