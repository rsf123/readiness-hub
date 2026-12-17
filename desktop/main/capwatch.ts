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
      const parsed = value ? new Date(value) : null;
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
