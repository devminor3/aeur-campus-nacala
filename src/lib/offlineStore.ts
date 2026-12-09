import { CertificateRecord } from '../types/repository';

const DB_NAME = 'aeur_nacala_offline_db';
const DB_VERSION = 1;
const STORE_ACCOUNTS = 'offline_accounts';
const STORE_CERTS = 'cached_certificates';

export interface OfflineAccountRecord {
  username: string;
  fullName: string;
  course?: string;
  studentNumber: string;
  email?: string;
  avatarDataUrl?: string;
  salt: string;
  passwordHash: string;
  linkedGoogleUid?: string;
  linkedOnlineUid?: string;
  linkedOnlineEmail?: string;
  lastSyncedAt?: string;
  sentToAdmins?: boolean;
  queuedForAdminReport?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type OfflineAccountPublic = Omit<OfflineAccountRecord, 'salt' | 'passwordHash'>;

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ACCOUNTS)) {
        db.createObjectStore(STORE_ACCOUNTS, { keyPath: 'username' });
      }
      if (!db.objectStoreNames.contains(STORE_CERTS)) {
        db.createObjectStore(STORE_CERTS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function derivePasswordHash(password: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltBytes = new Uint8Array(
    saltHex.match(/.{1,2}/g)?.map((byte) => parseInt(byte, 16)) || []
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: 60000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return toHex(bits);
}

function stripSecrets(rec: OfflineAccountRecord): OfflineAccountPublic {
  const { salt: _s, passwordHash: _p, ...rest } = rec;
  return rest;
}

export async function createOfflineAccount(input: {
  username: string;
  fullName: string;
  course?: string;
  studentNumber: string;
  email?: string;
  password: string;
  avatarDataUrl?: string;
  linkedGoogleUid?: string;
  linkedOnlineUid?: string;
  linkedOnlineEmail?: string;
}): Promise<OfflineAccountPublic> {
  const username = input.username.trim().toLowerCase();
  const studentNumberClean = input.studentNumber.trim().toLowerCase();
  const emailClean = (input.email || '').trim().toLowerCase();
  const googleEmailClean = (input.linkedOnlineEmail || '').trim().toLowerCase();
  const googleUidClean = (input.linkedGoogleUid || input.linkedOnlineUid || '').trim();

  if (username.length < 3) {
    throw new Error('O identificador deve ter pelo menos 3 caracteres.');
  }
  if (input.password.length < 6) {
    throw new Error('Para proteção da conta, a senha deve ter pelo menos 6 caracteres.');
  }

  const db = await openOfflineDb();
  const allAccounts = await new Promise<OfflineAccountRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE_ACCOUNTS, 'readonly');
    const req = tx.objectStore(STORE_ACCOUNTS).getAll();
    req.onsuccess = () => resolve((req.result as OfflineAccountRecord[]) || []);
    req.onerror = () => reject(req.error);
  });

  const duplicate = allAccounts.find((item) => {
    if (item.username === username) return true;
    if (studentNumberClean && item.studentNumber.trim().toLowerCase() === studentNumberClean) {
      return true;
    }
    const itemEmail = (item.email || '').trim().toLowerCase();
    const itemGoogleEmail = (item.linkedOnlineEmail || '').trim().toLowerCase();
    if (emailClean && (itemEmail === emailClean || itemGoogleEmail === emailClean)) {
      return true;
    }
    if (
      googleEmailClean &&
      (itemEmail === googleEmailClean || itemGoogleEmail === googleEmailClean)
    ) {
      return true;
    }
    if (
      googleUidClean &&
      (item.linkedGoogleUid === googleUidClean || item.linkedOnlineUid === googleUidClean)
    ) {
      return true;
    }
    return false;
  });

  if (duplicate) {
    throw new Error(
      'Esta conta já existe. Um estudante não pode repetir a mesma conta offline e online.'
    );
  }

  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const salt = toHex(saltBytes.buffer);
  const passwordHash = await derivePasswordHash(input.password, salt);
  const now = new Date().toISOString();

  const record: OfflineAccountRecord = {
    username,
    fullName: input.fullName.trim(),
    course: input.course?.trim() || undefined,
    studentNumber: input.studentNumber.trim(),
    email: input.email?.trim() || undefined,
    avatarDataUrl: input.avatarDataUrl,
    salt,
    passwordHash,
    linkedGoogleUid: googleUidClean || undefined,
    linkedOnlineUid: googleUidClean || undefined,
    linkedOnlineEmail: input.linkedOnlineEmail?.trim() || undefined,
    sentToAdmins: false,
    queuedForAdminReport: true,
    createdAt: now,
    updatedAt: now,
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_ACCOUNTS, 'readwrite');
    tx.objectStore(STORE_ACCOUNTS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  return stripSecrets(record);
}

export async function loginOfflineAccount(
  identifierInput: string,
  password: string
): Promise<OfflineAccountPublic> {
  const key = identifierInput.trim().toLowerCase();
  const db = await openOfflineDb();
  const allAccounts = await new Promise<OfflineAccountRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE_ACCOUNTS, 'readonly');
    const req = tx.objectStore(STORE_ACCOUNTS).getAll();
    req.onsuccess = () => resolve((req.result as OfflineAccountRecord[]) || []);
    req.onerror = () => reject(req.error);
  });

  const record = allAccounts.find(
    (acc) =>
      acc.username === key ||
      acc.studentNumber.trim().toLowerCase() === key ||
      (acc.email || '').trim().toLowerCase() === key ||
      (acc.linkedOnlineEmail || '').trim().toLowerCase() === key
  );

  if (!record) {
    throw new Error('Conta offline não encontrada neste dispositivo.');
  }

  const hash = await derivePasswordHash(password, record.salt);
  if (hash !== record.passwordHash) {
    throw new Error('Senha incorreta para esta conta.');
  }

  return stripSecrets(record);
}

export async function updateOfflineAccountProfile(
  usernameInput: string,
  updates: {
    fullName?: string;
    course?: string;
    studentNumber?: string;
    email?: string;
    avatarDataUrl?: string;
    linkedGoogleUid?: string;
    linkedOnlineUid?: string;
    linkedOnlineEmail?: string;
    lastSyncedAt?: string;
    sentToAdmins?: boolean;
    queuedForAdminReport?: boolean;
  }
): Promise<OfflineAccountPublic> {
  const username = usernameInput.trim().toLowerCase();
  const db = await openOfflineDb();
  const existing = await new Promise<OfflineAccountRecord | undefined>(
    (resolve, reject) => {
      const tx = db.transaction(STORE_ACCOUNTS, 'readonly');
      const req = tx.objectStore(STORE_ACCOUNTS).get(username);
      req.onsuccess = () => resolve(req.result as OfflineAccountRecord | undefined);
      req.onerror = () => reject(req.error);
    }
  );

  if (!existing) {
    throw new Error('Conta offline não encontrada.');
  }

  const updated: OfflineAccountRecord = {
    ...existing,
    ...updates,
    updatedAt: new Date().toISOString(),
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_ACCOUNTS, 'readwrite');
    tx.objectStore(STORE_ACCOUNTS).put(updated);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  return stripSecrets(updated);
}

export async function syncLocalOfflinePassword(
  usernameInput: string,
  newPassword: string
): Promise<OfflineAccountPublic | null> {
  if (newPassword.length < 6) return null;
  const username = usernameInput.trim().toLowerCase();
  const db = await openOfflineDb();
  const existing = await new Promise<OfflineAccountRecord | undefined>(
    (resolve, reject) => {
      const tx = db.transaction(STORE_ACCOUNTS, 'readonly');
      const req = tx.objectStore(STORE_ACCOUNTS).get(username);
      req.onsuccess = () => resolve(req.result as OfflineAccountRecord | undefined);
      req.onerror = () => reject(req.error);
    }
  );
  if (!existing) return null;

  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const salt = toHex(saltBytes.buffer);
  const passwordHash = await derivePasswordHash(newPassword, salt);

  const updated: OfflineAccountRecord = {
    ...existing,
    salt,
    passwordHash,
    updatedAt: new Date().toISOString(),
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_ACCOUNTS, 'readwrite');
    tx.objectStore(STORE_ACCOUNTS).put(updated);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  return stripSecrets(updated);
}

export async function listOfflineAccounts(): Promise<OfflineAccountPublic[]> {
  try {
    const db = await openOfflineDb();
    const list = await new Promise<OfflineAccountRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_ACCOUNTS, 'readonly');
      const req = tx.objectStore(STORE_ACCOUNTS).getAll();
      req.onsuccess = () => resolve((req.result as OfflineAccountRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    return list.map(stripSecrets);
  } catch {
    return [];
  }
}

export async function cacheCertificatesOffline(
  certs: CertificateRecord[]
): Promise<void> {
  if (certs.length === 0) return;
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CERTS, 'readwrite');
      const store = tx.objectStore(STORE_CERTS);
      for (const cert of certs) {
        store.put(cert);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore cache failure silently
  }
}

export async function getCachedCertificatesOffline(): Promise<CertificateRecord[]> {
  try {
    const db = await openOfflineDb();
    return await new Promise<CertificateRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_CERTS, 'readonly');
      const req = tx.objectStore(STORE_CERTS).getAll();
      req.onsuccess = () => resolve((req.result as CertificateRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}
