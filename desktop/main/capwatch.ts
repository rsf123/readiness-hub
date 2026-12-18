/**
 * CAPWATCH: download from eServices, and turn the ZIP into the payload the UI expects.
 *
 * No Electron imports, so this runs under plain `node --test`.
 */
import JSZip from 'jszip';

export const CAPWATCH_URL = 'https://www.capnhq.gov/CAP.CapWatchAPI.Web/api/cw';

/** ZIP entry name (without .txt) → where it goes in the payload. Mirrors Code.gs `fileMap`. */
const FILES: Record<string, ['config' | 'data', string]> = {
  PL_Paths: ['config', 'paths'],
  PL_Groups: ['config', 'groups'],
  PL_Tasks: ['config', 'tasks'],
  PL_TaskGroupAssignments: ['config', 'assignments'],
  CdtAchvEnum: ['config', 'cadetAchvEnum'],
  Achievements: ['config', 'esAchievements'],
  Tasks: ['config', 'esTasks'],
  AchvStepTasks: ['config', 'esAchvStepTasks'],
  AchvStepAchv: ['config', 'esAchvStepAchv'],
  PL_MemberTaskCredit: ['data', 'memberTasks'],
  PL_MemberPathCredit: ['data', 'memberPaths'],
  MbrAchievements: ['data', 'esMbrAchievements'],
  MbrTasks: ['data', 'esMbrTasks'],
  Member: ['data', 'members'],
  SpecTrack: ['data', 'tracks'],
  Organization: ['data', 'organization'],
  CadetDutyPositions: ['data', 'cadetDuty'],
  DutyPosition: ['data', 'duty'],
  SeniorLevel: ['data', 'seniorLevels'],
  MbrCommittee: ['data', 'committees'],
  MbrContact: ['data', 'contacts'],
  CadetAchv: ['data', 'cadetAchv'],
  CadetAchvAprs: ['data', 'cadetAchvAprs'],
  CadetAchvFullReport: ['data', 'cadetAchvFullReport'],
  CadetActivities: ['data', 'cadetActivities'],
  CadetHFZInformation: ['data', 'cadetHFZ'],
  CadetPhase: ['data', 'cadetPhase'],
  CadetRank: ['data', 'cadetRank'],
  CadetAwards: ['data', 'cadetAwards'],
  Training: ['data', 'training'],
  SeniorAwards: ['data', 'seniorAwards'],
  OFlight: ['data', 'oFlights'],
  ORGStatistics: ['data', 'orgStats'],
  SafetyBriefingsMonthly: ['data', 'safetyMonthly'],
  AttendanceLogMeeting: ['data', 'attendanceMeetings'],
  AttendanceLogAttendee: ['data', 'attendanceAttendees'],
  MbrTransfer: ['data', 'transfers'],
  Commanders: ['data', 'commanders'],
  OrgMeetings: ['data', 'orgMeetings'],
  OrgContact: ['data', 'orgContacts'],
  OrgAddresses: ['data', 'orgAddresses'],
  OrgSquadron_Of_Merit: ['data', 'squadronOfMerit'],
  aircraft: ['data', 'aircraft'],
  vehicles: ['data', 'vehicles'],
  vehicles_usage: ['data', 'vehicleUsage'],
  vehicles_maintenance: ['data', 'vehicleMaintenance'],
  equipment: ['data', 'equipment'],
  property: ['data', 'property'],
  MemberCurrency: ['data', 'memberCurrency'],
  PL_VolUInstructors: ['data', 'voluInstructors'],
};

const CAPWATCH_ZONE = 'America/Chicago';

/** Milliseconds the CAPWATCH zone is behind UTC at this instant (negative), handling daylight saving. */
function zoneOffsetMs(utcMs: number): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: CAPWATCH_ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(new Date(utcMs)).map((part) => [part.type, part.value]),
  );
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(utcMs / 1000) * 1000;
}

/**
 * DownLoadDate.txt holds the time eServices made the file, as plain wall-clock text with no time zone.
 * eServices writes it in US Central time, so read it as Central rather than as this computer's time zone;
 * otherwise a user in another zone sees a time that is off by the difference.
 * Returns null when the text isn't in the expected "M/D/YYYY h:mm:ss AM" form.
 */
export function parseCapwatchDownloadDate(text: string): Date | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i.exec(text.trim());
  if (!m) return null;
  let hour = +m[4] % 12;
  if (m[7].toUpperCase() === 'PM') hour += 12;
  const wall = Date.UTC(+m[3], +m[1] - 1, +m[2], hour, +m[5], m[6] ? +m[6] : 0);
  const first = wall - zoneOffsetMs(wall);
  return new Date(wall - zoneOffsetMs(first));
}

/** Without these the dashboards are meaningless, so a ZIP lacking them never replaces good data. */
const REQUIRED = ['Member', 'Organization'];

export interface Payload {
  config: Record<string, string>;
  data: Record<string, string>;
  meta: { lastUpdated: string; source: string };
}

/** The UI never uses SSN, so it is blanked before anything touches disk. */
export function blankColumn(csv: string, column: string): string {
  const lines = csv.split('\n');
  const split = (line: string) => line.match(/("(?:[^"]|"")*"|[^,]*)(,|$)/g) ?? [];
  const header = split(lines[0] ?? '').map((f) => f.replace(/,$/, '').replace(/["\r]/g, '').trim());
  const index = header.indexOf(column);
  if (index < 0) return csv;
  return lines
    .map((line, n) => {
      if (n === 0) return line;
      const fields = split(line);
      if (fields[index] === undefined) return line;
      fields[index] = fields[index].endsWith(',') ? ',' : '';
      return fields.join('');
    })
    .join('\n');
}

export async function parseCapwatchZip(zip: Uint8Array, source: string): Promise<Payload> {
  let archive: JSZip;
  try {
    archive = await JSZip.loadAsync(zip);
  } catch {
    throw new Error('That is not a CAPWATCH ZIP file.');
  }
  const payload: Payload = { config: {}, data: {}, meta: { lastUpdated: new Date().toISOString(), source } };
  const found = new Set<string>();

  for (const entry of Object.values(archive.files)) {
    if (entry.dir) continue;
    const name = entry.name.split('/').pop()!.replace(/\.txt$/i, '');
    if (name === 'DownLoadDate') {
      const value = (await entry.async('string')).split('\n')[1]?.replace(/["\r]/g, '').trim();
      const parsed = value ? parseCapwatchDownloadDate(value) ?? new Date(value) : null;
      if (parsed && !Number.isNaN(parsed.getTime())) payload.meta.lastUpdated = parsed.toISOString();
      continue;
    }
    const target = FILES[name];
    if (!target) continue;
    let text = await entry.async('string');
    if (name === 'Member') text = blankColumn(text, 'SSN');
    payload[target[0]][target[1]] = text;
    found.add(name);
  }

  const missing = REQUIRED.filter((name) => !found.has(name));
  if (missing.length) throw new Error(`ZIP is missing ${missing.join(' and ')}; it is not a complete CAPWATCH export.`);
  return payload;
}

export class CapwatchAuthError extends Error {}

export interface DownloadOptions {
  orgId: string;
  username: string;
  password: string;
  fetchImpl?: typeof fetch;
  retryDelayMs?: number;
}

export async function downloadCapwatch(options: DownloadOptions): Promise<Uint8Array> {
  const { orgId, username, password, fetchImpl = fetch, retryDelayMs = 5000 } = options;
  const url = `${CAPWATCH_URL}?ORGID=${encodeURIComponent(orgId)}&unitOnly=0`;
  const authorization = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
  let failure = 'unknown error';

  for (let attempt = 1; attempt <= 3; attempt++) {
    let response: Response | null = null;
    try {
      response = await fetchImpl(url, { headers: { Authorization: authorization }, signal: AbortSignal.timeout(180_000) });
      if (response.ok) return new Uint8Array(await response.arrayBuffer());
      failure = `CAPWATCH returned HTTP ${response.status}`;
    } catch (error) {
      failure = `Could not reach CAPWATCH (${(error as Error).message})`;
    }
    // Never retry a credential failure: repeated bad logins can lock an eServices account.
    if (response?.status === 401) throw new CapwatchAuthError('eServices rejected the username or password.');
    if (response?.status === 403) throw new CapwatchAuthError(`This account is not allowed to download CAPWATCH for ORGID ${orgId}.`);
    if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
  }
  throw new Error(`${failure}. CAPWATCH is also unavailable nightly from 12:00 to 2:30 AM Central.`);
}
