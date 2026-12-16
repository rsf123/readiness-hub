/**
 * Everything persisted, under one directory: settings, the encrypted eServices credentials
 * and the last good CAPWATCH payload. `vault` is Electron's safeStorage (Keychain / DPAPI),
 * injected so this stays testable.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Payload } from './capwatch';

export interface Vault {
  isEncryptionAvailable(): boolean;
  encryptString(plain: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

export interface Settings {
  orgId: string;
  autoSync: boolean;
  /** Set after a rejected login, so startup does not keep hammering eServices with it. */
  authFailed: boolean;
  lastSync: string | null;
}

export interface Credentials {
  username: string;
  password: string;
}

const DEFAULTS: Settings = { orgId: '', autoSync: true, authFailed: false, lastSync: null };

export function createStore(dir: string, vault: Vault) {
  const settingsFile = join(dir, 'settings.json');
  const credentialsFile = join(dir, 'credentials.bin');
  const payloadFile = join(dir, 'capwatch.json');

  // Write-then-rename: a crash mid-write must not destroy the previous good copy.
  const write = (file: string, content: string | Buffer) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${file}.tmp`, content, { mode: 0o600 });
    renameSync(`${file}.tmp`, file);
  };

  const readJson = <T>(file: string): T | null => {
    try {
      return JSON.parse(readFileSync(file, 'utf8')) as T;
    } catch {
      return null;
    }
  };

  const settings = (): Settings => ({ ...DEFAULTS, ...readJson<Settings>(settingsFile) });

  return {
    settings,
    saveSettings(patch: Partial<Settings>): Settings {
      const next = { ...settings(), ...patch };
      write(settingsFile, JSON.stringify(next));
      return next;
    },
    credentials(): Credentials | null {
      if (!existsSync(credentialsFile)) return null;
      try {
        return JSON.parse(vault.decryptString(readFileSync(credentialsFile)));
      } catch {
        return null;
      }
    },
    saveCredentials(credentials: Credentials) {
      if (!vault.isEncryptionAvailable()) throw new Error('This computer cannot encrypt the password, so it was not saved.');
      write(credentialsFile, vault.encryptString(JSON.stringify(credentials)));
    },
    payload: () => readJson<Payload>(payloadFile),
    savePayload: (payload: Payload) => write(payloadFile, JSON.stringify(payload)),
    forget() {
      for (const file of [settingsFile, credentialsFile, payloadFile]) rmSync(file, { force: true });
    },
  };
}

export type Store = ReturnType<typeof createStore>;
