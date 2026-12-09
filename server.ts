import 'dotenv/config';
import crypto from 'crypto';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import nodemailer from 'nodemailer';
import path from 'path';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT || 3000);
const CAMPUS_AUTHORIZATION_EMAIL = 'campusnacalaaeur@gmail.com';
const DATA_DIR = path.resolve(process.cwd(), '.data');
const ADMIN_CREDS_FILE = path.join(DATA_DIR, 'admin-creds.json');
const PORTAL_STORE_FILE = path.join(DATA_DIR, 'portal-store.json');
const FIREBASE_CONFIG_FILE = path.resolve(process.cwd(), 'firebase-applet-config.json');

const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

type AdminUniqueId = 'AEUR-COORD-01' | 'AEUR-VICE-02' | 'AEUR-SEC-03';
type AdminAuthorityLevel = 'supreme' | 'standard';
type AdminRoleSlug = 'coordinator' | 'vice_coordinator' | 'secretary';

interface AuthorizedAdminDef {
  adminId: AdminUniqueId;
  fullName: string;
  cargo: string;
  roleSlug: AdminRoleSlug;
  authority: AdminAuthorityLevel;
  envVar: string;
  fallbackEnvVar?: string;
}

const AUTHORIZED_ADMINS_MAP: Record<AdminUniqueId, AuthorizedAdminDef> = {
  'AEUR-COORD-01': {
    adminId: 'AEUR-COORD-01',
    fullName: 'Pedro Julião da Costa Nobre Júnior',
    cargo: 'Coordenador da Associação dos Estudantes',
    roleSlug: 'coordinator',
    authority: 'supreme',
    envVar: 'ADMIN_PASSCODE_COORD',
    fallbackEnvVar: 'ADMIN_PASSCODE',
  },
  'AEUR-VICE-02': {
    adminId: 'AEUR-VICE-02',
    fullName: 'Zélia Muze Langa',
    cargo: 'Vice-Coordenadora',
    roleSlug: 'vice_coordinator',
    authority: 'standard',
    envVar: 'ADMIN_PASSCODE_VICE',
  },
  'AEUR-SEC-03': {
    adminId: 'AEUR-SEC-03',
    fullName: 'Achime Shaira Narciso Nhanombe',
    cargo: 'Secretaria',
    roleSlug: 'secretary',
    authority: 'standard',
    envVar: 'ADMIN_PASSCODE_SEC',
  },
};

interface StoredAdminCred {
  adminId: AdminUniqueId;
  salt: string;
  passwordHash: string;
  claimedAt: string;
}

interface AdminCredsFile {
  admins: Partial<Record<AdminUniqueId, StoredAdminCred>>;
}

interface StoredUserAuthCred {
  username: string;
  salt: string;
  passwordHash: string;
}

interface PortalStore {
  certificates: Array<Record<string, unknown>>;
  students: Array<Record<string, unknown>>;
  repositoryDocs: Array<Record<string, unknown>>;
  permissions: Array<Record<string, unknown>>;
  templates: Array<Record<string, unknown>>;
  accessLogs: Array<Record<string, unknown>>;
  registeredAccounts: Array<Record<string, unknown>>;
  userCredentials: Record<string, StoredUserAuthCred>;
  certificateRequests: Array<Record<string, unknown>>;
  driveExportRequests: Array<Record<string, unknown>>;
  portalMessages: Array<Record<string, unknown>>;
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function resolveAuthorizedAdmin(rawId: unknown): AuthorizedAdminDef | null {
  if (typeof rawId !== 'string') return null;
  const key = rawId.trim().toUpperCase() as AdminUniqueId;
  return AUTHORIZED_ADMINS_MAP[key] || null;
}

function getEnvPasscodeForAdmin(def: AuthorizedAdminDef): string | null {
  const primary = (process.env[def.envVar] || '').trim();
  if (primary) return primary;
  if (def.fallbackEnvVar) {
    const fb = (process.env[def.fallbackEnvVar] || '').trim();
    if (fb) return fb;
  }
  return null;
}

function loadAdminCreds(): AdminCredsFile {
  ensureDataDir();
  try {
    if (!fs.existsSync(ADMIN_CREDS_FILE)) return { admins: {} };
    const parsed = JSON.parse(fs.readFileSync(ADMIN_CREDS_FILE, 'utf8')) as AdminCredsFile;
    return { admins: parsed.admins || {} };
  } catch {
    return { admins: {} };
  }
}

function saveAdminCreds(file: AdminCredsFile) {
  ensureDataDir();
  fs.writeFileSync(ADMIN_CREDS_FILE, JSON.stringify(file, null, 2), 'utf8');
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function timingSafeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

interface AdminTokenPayload {
  adminId: AdminUniqueId;
  fullName: string;
  cargo: string;
  roleSlug: AdminRoleSlug;
  authority: AdminAuthorityLevel;
  iat: number;
  exp: number;
}

function signAdminToken(def: AuthorizedAdminDef): string {
  const payload: AdminTokenPayload = {
    adminId: def.adminId,
    fullName: def.fullName,
    cargo: def.cargo,
    roleSlug: def.roleSlug,
    authority: def.authority,
    iat: Date.now(),
    exp: Date.now() + 1000 * 60 * 60 * 12,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyAdminToken(token: string): AdminTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  if (!timingSafeCompare(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as AdminTokenPayload;
    const def = resolveAuthorizedAdmin(parsed.adminId);
    if (!def || !parsed.exp || Date.now() > parsed.exp) return null;
    return {
      ...parsed,
      adminId: def.adminId,
      fullName: def.fullName,
      cargo: def.cargo,
      roleSlug: def.roleSlug,
      authority: def.authority,
    };
  } catch {
    return null;
  }
}

function signUserToken(accountId: string, username: string): string {
  const payload = {
    accountId,
    username,
    iat: Date.now(),
    exp: Date.now() + 1000 * 60 * 60 * 24,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`usr:${encoded}`)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyUserToken(token: string): { accountId: string; username: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`usr:${encoded}`)
    .digest('base64url');
  if (!timingSafeCompare(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as { accountId?: string; username?: string; exp?: number };
    if (!parsed.accountId || !parsed.username || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return { accountId: parsed.accountId, username: parsed.username };
  } catch {
    return null;
  }
}

function loadStore(): PortalStore {
  ensureDataDir();
  try {
    if (fs.existsSync(PORTAL_STORE_FILE)) {
      const parsed = JSON.parse(
        fs.readFileSync(PORTAL_STORE_FILE, 'utf8')
      ) as Partial<PortalStore>;
      return {
        certificates: Array.isArray(parsed.certificates) ? parsed.certificates : [],
        students: Array.isArray(parsed.students) ? parsed.students : [],
        repositoryDocs: Array.isArray(parsed.repositoryDocs) ? parsed.repositoryDocs : [],
        permissions: Array.isArray(parsed.permissions) ? parsed.permissions : [],
        templates: Array.isArray(parsed.templates) ? parsed.templates : [],
        accessLogs: Array.isArray(parsed.accessLogs) ? parsed.accessLogs : [],
        registeredAccounts: Array.isArray(parsed.registeredAccounts)
          ? parsed.registeredAccounts
          : [],
        userCredentials:
          parsed.userCredentials && typeof parsed.userCredentials === 'object'
            ? parsed.userCredentials
            : {},
        certificateRequests: Array.isArray(parsed.certificateRequests)
          ? parsed.certificateRequests
          : [],
        driveExportRequests: Array.isArray(parsed.driveExportRequests)
          ? parsed.driveExportRequests
          : [],
        portalMessages: Array.isArray(parsed.portalMessages)
          ? parsed.portalMessages
          : [],
      };
    }
  } catch {
    // Fallback
  }
  return {
    certificates: [],
    students: [],
    repositoryDocs: [],
    permissions: [],
    templates: [],
    accessLogs: [],
    registeredAccounts: [],
    userCredentials: {},
    certificateRequests: [],
    driveExportRequests: [],
    portalMessages: [],
  };
}

function saveStore(store: PortalStore) {
  ensureDataDir();
  fs.writeFileSync(PORTAL_STORE_FILE, JSON.stringify(store, null, 2), 'utf8');
}

interface AuthedRequest extends Request {
  adminSession?: AdminTokenPayload;
}

function requireAdminAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autenticação administrativa necessária.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const verified = verifyAdminToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Sessão administrativa inválida ou expirada.' });
    return;
  }
  req.adminSession = verified;
  next();
}

function requireSupremeAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.adminSession || req.adminSession.authority !== 'supreme') {
    res.status(403).json({
      error:
        'Apenas o Coordenador (Pedro Julião da Costa Nobre Júnior · AEUR-COORD-01) possui autoridade máxima para autorizar esta operação.',
    });
    return;
  }
  next();
}

function clampString(val: unknown, max: number): string {
  return typeof val === 'string' ? val.trim().slice(0, max) : '';
}

function pushLog(
  store: PortalStore,
  entry: {
    action: string;
    actorUid: string;
    actorName?: string;
    actorEmail?: string;
    targetType: string;
    targetId?: string;
    targetLabel: string;
    categoryCode?: string;
    details?: string;
  }
) {
  store.accessLogs.unshift({
    id: `srvlog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    ...entry,
    createdAt: new Date().toISOString(),
  });
  store.accessLogs = store.accessLogs.slice(0, 400);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Explicitly block direct HTTP access to server credential folders
  app.use(['/credenciais_admin', '/.data'], (_req, res) => {
    res.status(403).json({ error: 'Acesso proibido.' });
  });

  // --- Admin Auth Status / Setup / Login (Strictly 3 Authorized Admins, IDs Hidden) ---
  app.get('/api/admin/status', (_req, res) => {
    const creds = loadAdminCreds();
    const configuredCount = (Object.values(AUTHORIZED_ADMINS_MAP) as AuthorizedAdminDef[]).filter(
      (def) => Boolean(getEnvPasscodeForAdmin(def) || creds.admins[def.adminId])
    ).length;
    res.json({
      totalAuthorizedAdmins: 3,
      configuredCount,
    });
  });

  app.post('/api/admin/claim', (req, res) => {
    const def = resolveAuthorizedAdmin(req.body?.adminId);
    if (!def) {
      res.status(403).json({
        error:
          'ID não autorizado. Apenas os 3 IDs oficiais da AEUR (Pedro Julião da Costa Nobre Júnior, Zélia Muze Langa e Achime Shaira Narciso Nhanombe) podem aceder.',
      });
      return;
    }

    const envPass = getEnvPasscodeForAdmin(def);
    const creds = loadAdminCreds();
    if (envPass || creds.admins[def.adminId]) {
      res.status(409).json({
        error: `A senha para ${def.fullName} (${def.adminId}) já foi configurada.`,
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 6) {
      res.status(400).json({
        error: 'A senha administrativa deve ter pelo menos 6 caracteres.',
      });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(password, salt);
    creds.admins[def.adminId] = {
      adminId: def.adminId,
      salt,
      passwordHash,
      claimedAt: new Date().toISOString(),
    };
    saveAdminCreds(creds);

    const store = loadStore();
    pushLog(store, {
      action: 'login',
      actorUid: def.adminId,
      actorName: `${def.fullName} (${def.cargo})`,
      targetType: 'session',
      targetLabel: `Ativação inicial ${def.adminId}`,
      details: `Credencial ativada e sessão iniciada como ${def.cargo}`,
    });
    saveStore(store);

    const token = signAdminToken(def);
    res.json({
      token,
      admin: {
        adminId: def.adminId,
        fullName: def.fullName,
        cargo: def.cargo,
        roleSlug: def.roleSlug,
        authority: def.authority,
      },
    });
  });

  app.post('/api/admin/login', (req, res) => {
    const def = resolveAuthorizedAdmin(req.body?.adminId);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!def) {
      res.status(403).json({
        error:
          'ID administrativo não reconhecido. Consulte o documento de credenciais da administração.',
      });
      return;
    }

    const envPass = getEnvPasscodeForAdmin(def);
    if (envPass) {
      if (!password) {
        res.status(400).json({ error: 'Introduza a senha administrativa.' });
        return;
      }
      if (!timingSafeCompare(password, envPass)) {
        res.status(401).json({ error: 'Senha inválida para este ID administrativo.' });
        return;
      }
    } else {
      const creds = loadAdminCreds();
      const claimed = creds.admins[def.adminId];
      if (!claimed) {
        res.status(412).json({
          needsInitialSetup: true,
          cargo: def.cargo,
          fullName: def.fullName,
          error: `Primeiro acesso para ${def.cargo}. Defina e confirme a sua senha pessoal para ativar.`,
        });
        return;
      }
      if (!password) {
        res.status(400).json({ error: 'Introduza a senha administrativa.' });
        return;
      }
      const derived = hashPassword(password, claimed.salt);
      if (!timingSafeCompare(derived, claimed.passwordHash)) {
        res.status(401).json({ error: 'Senha inválida para este ID administrativo.' });
        return;
      }
    }

    const store = loadStore();
    pushLog(store, {
      action: 'login',
      actorUid: def.adminId,
      actorName: `${def.fullName} (${def.cargo})`,
      targetType: 'session',
      targetLabel: `Entrada Admin · ${def.adminId}`,
      details: `${def.cargo} entrou no modo administrativo`,
    });
    saveStore(store);

    const token = signAdminToken(def);
    res.json({
      token,
      admin: {
        adminId: def.adminId,
        fullName: def.fullName,
        cargo: def.cargo,
        roleSlug: def.roleSlug,
        authority: def.authority,
      },
    });
  });

  app.get('/api/admin/verify', requireAdminAuth, (req: AuthedRequest, res) => {
    res.json({ valid: true, admin: req.adminSession });
  });

  // --- Normal User Account Protection, Anti-Duplicate & Campus Email Authorization ---
  function isBareGoogleStub(
    store: PortalStore,
    a: Record<string, unknown>
  ): boolean {
    const idStr = String(a.id || '');
    const sn = String(a.studentNumber || '').trim();
    const uname = String(a.username || '').trim().toLowerCase();
    return (
      idStr.startsWith('google_') &&
      (!sn || sn === '—') &&
      !store.userCredentials[uname]
    );
  }

  function findDuplicateRegisteredAccount(
    store: PortalStore,
    params: {
      id?: string;
      username?: string;
      studentNumber?: string;
      email?: string;
      linkedOnlineEmail?: string;
      linkedGoogleUid?: string;
    },
    excludeId?: string,
    ignoreBareStubs = true
  ) {
    const u = (params.username || '').trim().toLowerCase();
    const sn = (params.studentNumber || '').trim().toLowerCase();
    const em = (params.email || '').trim().toLowerCase();
    const gEm = (params.linkedOnlineEmail || '').trim().toLowerCase();
    const gUid = (params.linkedGoogleUid || '').trim();

    return store.registeredAccounts.find((a) => {
      if (excludeId && String(a.id) === excludeId) return false;
      if (ignoreBareStubs && isBareGoogleStub(store, a)) return false;
      const aUser = String(a.username || '').trim().toLowerCase();
      const aSn = String(a.studentNumber || '').trim().toLowerCase();
      const aEm = String(a.email || '').trim().toLowerCase();
      const aGEm = String(a.linkedOnlineEmail || '').trim().toLowerCase();
      const aGUid = String(a.linkedGoogleUid || '').trim();

      if (u && aUser === u) return true;
      if (sn && sn !== '—' && aSn && aSn !== '—' && aSn === sn) return true;
      if (em && (aEm === em || aGEm === em)) return true;
      if (gEm && (aEm === gEm || aGEm === gEm)) return true;
      if (gUid && aGUid && aGUid === gUid) return true;
      return false;
    });
  }

  async function verifyCampusGoogleToken(
    accessToken: string | undefined
  ): Promise<{ email: string } | null> {
    if (!accessToken) return null;
    try {
      const resp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!resp.ok) return null;
      const info = (await resp.json()) as {
        email?: string;
        email_verified?: boolean;
      };
      if (
        info.email &&
        info.email_verified &&
        info.email.trim().toLowerCase() === CAMPUS_AUTHORIZATION_EMAIL
      ) {
        return { email: info.email.trim().toLowerCase() };
      }
      return null;
    } catch {
      return null;
    }
  }

  function getFirebaseApiKey(): string {
    try {
      if (fs.existsSync(FIREBASE_CONFIG_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(FIREBASE_CONFIG_FILE, 'utf8')) as {
          apiKey?: string;
        };
        if (parsed.apiKey) return parsed.apiKey;
      }
    } catch {
      // Ignore
    }
    return '';
  }

  async function verifyFirebaseIdToken(
    idToken: string | undefined
  ): Promise<{ uid: string; email?: string } | null> {
    if (!idToken) return null;
    const apiKey = getFirebaseApiKey();
    if (!apiKey) return null;
    try {
      const resp = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );
      if (!resp.ok) return null;
      const data = (await resp.json()) as {
        users?: Array<{ localId?: string; email?: string }>;
      };
      const first = data.users?.[0];
      if (!first?.localId) return null;
      return {
        uid: first.localId,
        email: first.email ? first.email.trim().toLowerCase() : undefined,
      };
    } catch {
      return null;
    }
  }

  async function sendInstitutionalEmail(params: {
    to: string;
    subject: string;
    bodyText: string;
  }): Promise<{ sent: boolean; channel: 'smtp' | 'resend' | 'portal_inbox' }> {
    const recipient = params.to.trim();
    if (!recipient || !recipient.includes('@')) {
      return { sent: false, channel: 'portal_inbox' };
    }

    const smtpUser = (process.env.SMTP_USER || '').trim();
    const smtpPass = (process.env.SMTP_PASS || '').trim();
    const smtpHost =
      (process.env.SMTP_HOST || '').trim() ||
      (smtpUser.toLowerCase().endsWith('@gmail.com') ? 'smtp.gmail.com' : '');
    const smtpPort = Number(process.env.SMTP_PORT || 465);
    const smtpFrom =
      (process.env.SMTP_FROM || '').trim() ||
      smtpUser ||
      `AEUR Campus Nacala <${CAMPUS_AUTHORIZATION_EMAIL}>`;

    if (smtpHost && smtpUser && smtpPass) {
      try {
        const transporter = nodemailer.createTransport({
          host: smtpHost,
          port: smtpPort,
          secure: smtpPort === 465,
          auth: { user: smtpUser, pass: smtpPass },
        });
        await transporter.sendMail({
          from: smtpFrom,
          to: recipient,
          subject: params.subject,
          text: params.bodyText,
        });
        return { sent: true, channel: 'smtp' };
      } catch (err) {
        console.warn('Falha no envio SMTP:', err);
      }
    }

    const resendKey = (process.env.RESEND_API_KEY || '').trim();
    if (resendKey) {
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: smtpFrom,
            to: [recipient],
            subject: params.subject,
            text: params.bodyText,
          }),
        });
        if (res.ok) {
          return { sent: true, channel: 'resend' };
        }
      } catch (err) {
        console.warn('Falha no envio Resend:', err);
      }
    }

    return { sent: false, channel: 'portal_inbox' };
  }

  function pushPortalMessage(
    store: PortalStore,
    entry: {
      accountId: string;
      recipientEmail: string;
      senderLabel: string;
      kind:
        | 'authorization_request'
        | 'registration_received'
        | 'account_authorized'
        | 'account_rejected';
      subject: string;
      bodyText: string;
      deliveryChannel: 'smtp' | 'resend' | 'gmail_api' | 'portal_inbox';
      deliveredByEmail: boolean;
    }
  ) {
    const record = {
      id: `pmsg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      ...entry,
      createdAt: new Date().toISOString(),
    };
    store.portalMessages.unshift(record);
    store.portalMessages = store.portalMessages.slice(0, 600);
    return record;
  }

  function buildServerStudentEmailContent(
    acc: Record<string, unknown>,
    authorized: boolean
  ) {
    const fullName = String(acc.fullName || 'Estudante');
    const course = String(acc.course || 'Não informado');
    const studentNumber = String(acc.studentNumber || '—');
    const username = String(acc.username || '');
    const linkedEmail = String(acc.linkedOnlineEmail || acc.email || '—');
    return {
      subject: authorized
        ? 'AEUR Campus Nacala · Utilizador Cadastrado e Autorizado'
        : 'AEUR Campus Nacala · Utilizador Cadastrado (Autorização Pendente)',
      bodyText: [
        `Saudações Académicas, ${fullName},`,
        '',
        authorized
          ? `Confirmamos que o seu utilizador já foi cadastrado e autorizado por ${CAMPUS_AUTHORIZATION_EMAIL} no portal AEUR Campus Nacala – Repositório Digital.`
          : `O seu utilizador já foi cadastrado no portal AEUR Campus Nacala – Repositório Digital e foi enviado o pedido de autorização para ${CAMPUS_AUTHORIZATION_EMAIL}.`,
        '',
        'Dados da Conta:',
        `- Nome Completo: ${fullName}`,
        `- Curso: ${course}`,
        `- Número de Estudante: ${studentNumber}`,
        `- ID de Utilizador: ${username}`,
        `- Conta Google Associada: ${linkedEmail}`,
        '',
        authorized
          ? `Estado: O usuário já foi cadastrado e autorizado por ${CAMPUS_AUTHORIZATION_EMAIL}.`
          : `Estado: Utilizador cadastrado · Aguarda autorização de ${CAMPUS_AUTHORIZATION_EMAIL}.`,
        '',
        'Associação dos Estudantes da Universidade Rovuma · Campus de Nacala',
      ].join('\n'),
    };
  }

  function buildServerCampusAuthRequestContent(acc: Record<string, unknown>) {
    const fullName = String(acc.fullName || 'Estudante');
    const course = String(acc.course || 'Não informado');
    const studentNumber = String(acc.studentNumber || '—');
    const username = String(acc.username || '');
    const email = String(acc.email || '—');
    const linkedOnlineEmail = String(acc.linkedOnlineEmail || '—');
    return {
      subject: `Pedido de Autorização Online · ${fullName} (${studentNumber !== '—' ? studentNumber : username})`,
      bodyText: [
        `Solicitação de autorização de ligação online para ${CAMPUS_AUTHORIZATION_EMAIL}:`,
        '',
        'O utilizador abaixo sincronizou/registou a sua conta no portal AEUR Campus Nacala e solicita autorização oficial:',
        `- Nome Completo: ${fullName}`,
        `- Curso: ${course}`,
        `- Número de Estudante: ${studentNumber}`,
        `- ID de Utilizador: ${username}`,
        `- E-mail de Registo: ${email}`,
        `- Conta Google Associada: ${linkedOnlineEmail}`,
        '',
        `Após aprovar, o sistema notificará o e-mail do utilizador (${email !== '—' ? email : linkedOnlineEmail}) confirmando que já foi cadastrado e autorizado por ${CAMPUS_AUTHORIZATION_EMAIL}.`,
      ].join('\n'),
    };
  }

  app.get('/api/portal/accounts/check-exists', (req, res) => {
    const store = loadStore();
    const dup = findDuplicateRegisteredAccount(
      store,
      {
        username: clampString(req.query?.username, 80),
        studentNumber: clampString(req.query?.studentNumber, 40),
        email: clampString(req.query?.email, 254),
        linkedOnlineEmail: clampString(req.query?.email, 254),
        linkedGoogleUid: clampString(req.query?.googleUid, 128),
      },
      undefined,
      true
    );
    if (!dup) {
      res.json({ exists: false });
      return;
    }
    res.json({
      exists: true,
      existing: {
        id: dup.id,
        username: dup.username,
        fullName: dup.fullName,
        course: dup.course,
        studentNumber: dup.studentNumber,
        accountType: dup.accountType,
        onlineAuthStatus: dup.onlineAuthStatus,
      },
    });
  });

  app.post('/api/portal/accounts/register', (req, res) => {
    const username = clampString(req.body?.username, 80).toLowerCase();
    const fullName = clampString(req.body?.fullName, 150);
    const course = clampString(req.body?.course, 140);
    const studentNumber = clampString(req.body?.studentNumber, 40);
    const email = clampString(req.body?.email, 254);
    const linkedOnlineEmail = clampString(req.body?.linkedOnlineEmail, 254);
    const linkedGoogleUid = clampString(req.body?.linkedGoogleUid, 128);
    const allowUpdate = req.body?.allowUpdate === true;
    const accountTypeRaw = clampString(req.body?.accountType, 24);
    const accountType =
      accountTypeRaw === 'online' ||
      accountTypeRaw === 'offline' ||
      accountTypeRaw === 'offline+online'
        ? accountTypeRaw
        : 'offline';
    const authMethod = clampString(req.body?.authMethod, 64) || 'password_protected';
    const avatarDataUrl = clampString(req.body?.avatarDataUrl, 160000);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || !fullName) {
      res.status(400).json({
        error: 'Identificador e nome completo são obrigatórios para registar a conta.',
      });
      return;
    }

    const store = loadStore();
    const id =
      clampString(req.body?.id, 128) || `acc_${username.replace(/[^a-z0-9_-]/gi, '_')}`;

    const duplicate = findDuplicateRegisteredAccount(
      store,
      {
        id,
        username,
        studentNumber,
        email,
        linkedOnlineEmail,
        linkedGoogleUid,
      },
      allowUpdate ? id : undefined,
      true
    );

    if (duplicate && !allowUpdate) {
      res.status(409).json({
        error:
          'Esta conta já existe. Um estudante não pode repetir a mesma conta offline e online.',
        existingAccount: {
          id: duplicate.id,
          username: duplicate.username,
          fullName: duplicate.fullName,
          studentNumber: duplicate.studentNumber,
          accountType: duplicate.accountType,
        },
      });
      return;
    }

    // Remove any bare Google stub belonging to this same Google UID / email when registering full student record
    if (!id.startsWith('google_') && (linkedGoogleUid || linkedOnlineEmail)) {
      store.registeredAccounts = store.registeredAccounts.filter((a) => {
        if (!isBareGoogleStub(store, a)) return true;
        const aGUid = String(a.linkedGoogleUid || '').trim();
        const aEm = String(a.linkedOnlineEmail || a.email || '').trim().toLowerCase();
        if (linkedGoogleUid && aGUid === linkedGoogleUid) return false;
        if (linkedOnlineEmail && aEm === linkedOnlineEmail.toLowerCase()) return false;
        return true;
      });
    }

    const existingIdx = store.registeredAccounts.findIndex(
      (a) =>
        a.id === id ||
        String(a.username || '').toLowerCase() === username ||
        (allowUpdate && duplicate && a.id === duplicate.id)
    );
    const now = new Date().toISOString();

    const prev = existingIdx >= 0 ? store.registeredAccounts[existingIdx] : null;
    const targetUsername = prev ? String(prev.username || username).toLowerCase() : username;

    if (password && password.length >= 6) {
      const salt = crypto.randomBytes(16).toString('hex');
      const passwordHash = hashPassword(password, salt);
      store.userCredentials[targetUsername] = {
        username: targetUsername,
        salt,
        passwordHash,
      };
    }

    const mergedType =
      prev && prev.accountType === 'offline' && accountType === 'online'
        ? 'offline+online'
        : prev && prev.accountType === 'online' && accountType === 'offline'
          ? 'offline+online'
          : linkedOnlineEmail || linkedGoogleUid
            ? 'offline+online'
            : accountType;

    const prevAuthStatus = prev?.onlineAuthStatus ? String(prev.onlineAuthStatus) : '';
    const nextOnlineAuthStatus =
      prevAuthStatus === 'authorized_by_campus_email'
        ? 'authorized_by_campus_email'
        : mergedType === 'offline' && !linkedOnlineEmail && !linkedGoogleUid
          ? 'offline_only'
          : 'pending_campus_email_auth';

    const record: Record<string, unknown> = {
      id: prev ? String(prev.id) : id,
      username: targetUsername,
      fullName,
      course: course || (prev?.course ? String(prev.course) : undefined),
      studentNumber: studentNumber || String(prev?.studentNumber || '—'),
      email: email || (prev?.email ? String(prev.email) : undefined),
      accountType: mergedType,
      authProtected: true,
      authMethod,
      linkedOnlineEmail:
        linkedOnlineEmail || (prev?.linkedOnlineEmail ? String(prev.linkedOnlineEmail) : undefined),
      linkedGoogleUid:
        linkedGoogleUid || (prev?.linkedGoogleUid ? String(prev.linkedGoogleUid) : undefined),
      onlineAuthStatus: nextOnlineAuthStatus,
      onlineAuthorizedBy: prev?.onlineAuthorizedBy
        ? String(prev.onlineAuthorizedBy)
        : undefined,
      onlineAuthorizedAt: prev?.onlineAuthorizedAt
        ? String(prev.onlineAuthorizedAt)
        : undefined,
      emailDispatchStatus: prev?.emailDispatchStatus
        ? String(prev.emailDispatchStatus)
        : 'not_sent',
      lastEmailedAt: prev?.lastEmailedAt ? String(prev.lastEmailedAt) : undefined,
      avatarDataUrl: avatarDataUrl || (prev?.avatarDataUrl ? String(prev.avatarDataUrl) : undefined),
      sentToAdminsAt: prev?.sentToAdminsAt ? String(prev.sentToAdminsAt) : now,
      driveExportStatus: prev?.driveExportStatus ? String(prev.driveExportStatus) : 'not_sent',
      driveFileId: prev?.driveFileId ? String(prev.driveFileId) : undefined,
      driveWebViewLink: prev?.driveWebViewLink ? String(prev.driveWebViewLink) : undefined,
      createdAt: prev?.createdAt ? String(prev.createdAt) : now,
      updatedAt: now,
    };

    if (existingIdx >= 0) {
      store.registeredAccounts[existingIdx] = record;
    } else {
      store.registeredAccounts.unshift(record);
    }

    pushLog(store, {
      action: 'account_register',
      actorUid: targetUsername,
      actorName: fullName,
      actorEmail: email || linkedOnlineEmail || undefined,
      targetType: 'account',
      targetId: String(record.id),
      targetLabel: `${fullName} (@${targetUsername})`,
      details: `Conta ${mergedType}${course ? ` (${course})` : ''} registada · Estado online: ${nextOnlineAuthStatus}`,
    });

    saveStore(store);

    const userToken = signUserToken(String(record.id), targetUsername);
    res.json({ account: record, userToken });
  });

  app.post('/api/portal/accounts/login', (req, res) => {
    const identifier = clampString(req.body?.username, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!identifier || !password) {
      res.status(400).json({ error: 'Informe o ID (ou N.º de Estudante / E-mail) e a senha da conta.' });
      return;
    }

    const store = loadStore();
    const account = store.registeredAccounts.find((a) => {
      const u = String(a.username || '').trim().toLowerCase();
      const sn = String(a.studentNumber || '').trim().toLowerCase();
      const em = String(a.email || '').trim().toLowerCase();
      const gEm = String(a.linkedOnlineEmail || '').trim().toLowerCase();
      return u === identifier || sn === identifier || em === identifier || gEm === identifier;
    });

    const credKey = account
      ? String(account.username || '').trim().toLowerCase()
      : identifier;
    const cred = store.userCredentials[credKey];

    if (!cred) {
      res.status(404).json({
        error: 'Conta não encontrada no servidor. Se criou offline neste dispositivo, verifique os seus dados.',
      });
      return;
    }

    const derived = hashPassword(password, cred.salt);
    if (!timingSafeCompare(derived, cred.passwordHash)) {
      res.status(401).json({ error: 'Senha incorreta para esta conta.' });
      return;
    }

    if (!account) {
      res.status(404).json({ error: 'Registo da conta não encontrado.' });
      return;
    }

    const userToken = signUserToken(String(account.id), credKey);
    res.json({ account, userToken });
  });

  app.post('/api/portal/accounts/:id/email-dispatched', (req, res) => {
    const id = clampString(req.params.id, 128);
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const validUser = token ? verifyUserToken(token) : null;
    const validAdmin = token ? verifyAdminToken(token) : null;
    if (!validUser && !validAdmin) {
      res.status(401).json({ error: 'Autenticação necessária.' });
      return;
    }

    const store = loadStore();
    const idx = store.registeredAccounts.findIndex((a) => String(a.id) === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Conta não encontrada.' });
      return;
    }
    if (validUser && validUser.accountId !== id) {
      res.status(403).json({ error: 'Sem permissão para atualizar este registo.' });
      return;
    }

    const now = new Date().toISOString();
    store.registeredAccounts[idx] = {
      ...store.registeredAccounts[idx],
      emailDispatchStatus: 'sent',
      lastEmailedAt: now,
      updatedAt: now,
    };

    pushLog(store, {
      action: 'authorization',
      actorUid: validAdmin ? validAdmin.adminId : validUser!.username,
      actorName: validAdmin
        ? validAdmin.fullName
        : String(store.registeredAccounts[idx].fullName || validUser!.username),
      targetType: 'account',
      targetId: id,
      targetLabel: `Envio de e-mail e Excel · @${String(store.registeredAccounts[idx].username)}`,
      details:
        clampString(req.body?.details, 300) ||
        'Notificação ao utilizador e lista em Excel enviadas para campusnacalaaeur@gmail.com',
    });

    saveStore(store);
    res.json({ account: store.registeredAccounts[idx] });
  });

  // Universal route: accepts ANY student account (userToken, adminToken, or Firebase ID token)
  // to send the authorization request to campusnacalaaeur@gmail.com and notify the user's email
  // WITHOUT requiring Google developer-only OAuth test-user permissions.
  app.post('/api/portal/accounts/:id/send-authorization-messages', async (req, res) => {
    const id = clampString(req.params.id, 128);
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const validUser = bearer ? verifyUserToken(bearer) : null;
    const validAdmin = bearer ? verifyAdminToken(bearer) : null;
    const firebaseToken = clampString(req.headers['x-firebase-id-token'], 4096);
    const firebaseUser = firebaseToken ? await verifyFirebaseIdToken(firebaseToken) : null;

    if (!validUser && !validAdmin && !firebaseUser) {
      res.status(401).json({ error: 'Autenticação necessária para enviar o pedido.' });
      return;
    }

    const store = loadStore();
    const idx = store.registeredAccounts.findIndex((a) => String(a.id) === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Conta não encontrada.' });
      return;
    }

    const acc = store.registeredAccounts[idx];
    const accEmail = String(acc.email || '').trim().toLowerCase();
    const accLinkedEmail = String(acc.linkedOnlineEmail || '').trim().toLowerCase();
    const accGoogleUid = String(acc.linkedGoogleUid || '').trim();

    if (!validAdmin) {
      const userMatches = Boolean(validUser && validUser.accountId === id);
      const fbMatches = Boolean(
        firebaseUser &&
          ((accGoogleUid && firebaseUser.uid === accGoogleUid) ||
            (firebaseUser.email &&
              (firebaseUser.email === accEmail || firebaseUser.email === accLinkedEmail)))
      );
      if (!userMatches && !fbMatches) {
        res.status(403).json({ error: 'Sem permissão para enviar pedido desta conta.' });
        return;
      }
    }

    const studentEmail = String(acc.email || acc.linkedOnlineEmail || '').trim();
    const isAlreadyAuthorized =
      String(acc.onlineAuthStatus || '') === 'authorized_by_campus_email';
    const campusMsgMeta = buildServerCampusAuthRequestContent(acc);
    const studentMsgMeta = buildServerStudentEmailContent(acc, isAlreadyAuthorized);

    const campusDelivery = await sendInstitutionalEmail({
      to: CAMPUS_AUTHORIZATION_EMAIL,
      subject: campusMsgMeta.subject,
      bodyText: campusMsgMeta.bodyText,
    });

    let studentDelivery: { sent: boolean; channel: 'smtp' | 'resend' | 'portal_inbox' } = {
      sent: false,
      channel: 'portal_inbox',
    };
    if (studentEmail) {
      studentDelivery = await sendInstitutionalEmail({
        to: studentEmail,
        subject: studentMsgMeta.subject,
        bodyText: studentMsgMeta.bodyText,
      });
    }

    const campusMessage = pushPortalMessage(store, {
      accountId: id,
      recipientEmail: CAMPUS_AUTHORIZATION_EMAIL,
      senderLabel: `${String(acc.fullName || acc.username)} (${studentEmail || '@' + String(acc.username)})`,
      kind: 'authorization_request',
      subject: campusMsgMeta.subject,
      bodyText: campusMsgMeta.bodyText,
      deliveryChannel: campusDelivery.channel,
      deliveredByEmail: campusDelivery.sent,
    });

    const studentMessage = studentEmail
      ? pushPortalMessage(store, {
          accountId: id,
          recipientEmail: studentEmail,
          senderLabel: CAMPUS_AUTHORIZATION_EMAIL,
          kind: isAlreadyAuthorized ? 'account_authorized' : 'registration_received',
          subject: studentMsgMeta.subject,
          bodyText: studentMsgMeta.bodyText,
          deliveryChannel: studentDelivery.channel,
          deliveredByEmail: studentDelivery.sent,
        })
      : null;

    const now = new Date().toISOString();
    store.registeredAccounts[idx] = {
      ...acc,
      emailDispatchStatus: 'sent',
      lastEmailedAt: now,
      updatedAt: now,
    };

    pushLog(store, {
      action: 'authorization',
      actorUid: String(acc.username || id),
      actorName: String(acc.fullName || acc.username),
      actorEmail: studentEmail || undefined,
      targetType: 'account',
      targetId: id,
      targetLabel: `Pedido de autorização · @${String(acc.username)}`,
      details: `Pedido enviado para ${CAMPUS_AUTHORIZATION_EMAIL} e registo notificado a ${studentEmail || 'utilizador'}`,
    });

    saveStore(store);

    res.json({
      ok: true,
      deliveredViaEmail: campusDelivery.sent || studentDelivery.sent,
      channel: campusDelivery.sent ? campusDelivery.channel : 'portal_inbox',
      account: store.registeredAccounts[idx],
      messages: [campusMessage, ...(studentMessage ? [studentMessage] : [])],
    });
  });

  app.get('/api/portal/accounts/:id/messages', async (req, res) => {
    const id = clampString(req.params.id, 128);
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const validUser = bearer ? verifyUserToken(bearer) : null;
    const validAdmin = bearer ? verifyAdminToken(bearer) : null;
    const firebaseToken = clampString(req.headers['x-firebase-id-token'], 4096);
    const firebaseUser = firebaseToken ? await verifyFirebaseIdToken(firebaseToken) : null;

    if (!validUser && !validAdmin && !firebaseUser) {
      res.status(401).json({ error: 'Autenticação necessária.' });
      return;
    }

    const store = loadStore();
    const acc = store.registeredAccounts.find((a) => String(a.id) === id);
    if (!acc) {
      res.status(404).json({ error: 'Conta não encontrada.' });
      return;
    }

    if (!validAdmin) {
      const accEmail = String(acc.email || '').trim().toLowerCase();
      const accLinkedEmail = String(acc.linkedOnlineEmail || '').trim().toLowerCase();
      const accGoogleUid = String(acc.linkedGoogleUid || '').trim();
      const userMatches = Boolean(validUser && validUser.accountId === id);
      const fbMatches = Boolean(
        firebaseUser &&
          ((accGoogleUid && firebaseUser.uid === accGoogleUid) ||
            (firebaseUser.email &&
              (firebaseUser.email === accEmail || firebaseUser.email === accLinkedEmail)))
      );
      if (!userMatches && !fbMatches) {
        res.status(403).json({ error: 'Sem permissão para consultar mensagens desta conta.' });
        return;
      }
    }

    const messages = store.portalMessages.filter((m) => String(m.accountId) === id);
    res.json({ account: acc, messages });
  });

  app.get('/api/portal/accounts/campus-pending', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const adminSess = bearer ? verifyAdminToken(bearer) : null;
    const campusToken = clampString(req.headers['x-campus-google-token'], 1024);
    const campusAuth = await verifyCampusGoogleToken(campusToken || undefined);
    const firebaseToken = clampString(req.headers['x-firebase-id-token'], 4096);
    const firebaseUser = firebaseToken ? await verifyFirebaseIdToken(firebaseToken) : null;
    const isCampusFirebase =
      firebaseUser?.email?.toLowerCase() === CAMPUS_AUTHORIZATION_EMAIL;

    if (!adminSess && !campusAuth && !isCampusFirebase) {
      res.status(403).json({
        error:
          'Apenas administradores ou a conta campusnacalaaeur@gmail.com podem consultar esta lista.',
      });
      return;
    }

    const store = loadStore();
    res.json({
      registeredAccounts: store.registeredAccounts,
      portalMessages: store.portalMessages,
    });
  });

  app.post('/api/admin/accounts/:id/authorize-online', async (req, res) => {
    const id = clampString(req.params.id, 128);
    const decision = req.body?.decision === 'reject' ? 'reject' : 'approve';
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const adminSess = bearer ? verifyAdminToken(bearer) : null;
    const campusToken = clampString(req.headers['x-campus-google-token'], 1024);
    const campusAuth = await verifyCampusGoogleToken(campusToken || undefined);
    const firebaseToken = clampString(req.headers['x-firebase-id-token'], 4096);
    const firebaseUser = firebaseToken ? await verifyFirebaseIdToken(firebaseToken) : null;
    const isCampusFirebase =
      firebaseUser?.email?.toLowerCase() === CAMPUS_AUTHORIZATION_EMAIL;

    if (!adminSess && !campusAuth && !isCampusFirebase) {
      res.status(403).json({
        error:
          'Autorização permitida apenas através do e-mail campusnacalaaeur@gmail.com ou da administração autorizada.',
      });
      return;
    }

    const store = loadStore();
    const idx = store.registeredAccounts.findIndex((a) => String(a.id) === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Conta não encontrada.' });
      return;
    }

    const now = new Date().toISOString();
    const authorizerLabel = campusAuth
      ? campusAuth.email
      : isCampusFirebase
        ? CAMPUS_AUTHORIZATION_EMAIL
        : `${adminSess!.fullName} (via campusnacalaaeur@gmail.com)`;
    const nextStatus =
      decision === 'approve' ? 'authorized_by_campus_email' : 'rejected';

    const updatedAcc: Record<string, unknown> = {
      ...store.registeredAccounts[idx],
      onlineAuthStatus: nextStatus,
      onlineAuthorizedBy: authorizerLabel,
      onlineAuthorizedAt: now,
      updatedAt: now,
    };

    const studentEmail = String(
      updatedAcc.email || updatedAcc.linkedOnlineEmail || ''
    ).trim();
    let deliveredViaEmail = false;
    let channel: 'smtp' | 'resend' | 'portal_inbox' = 'portal_inbox';
    let studentMessage: Record<string, unknown> | null = null;

    if (decision === 'approve') {
      const approvedMeta = buildServerStudentEmailContent(updatedAcc, true);
      if (studentEmail) {
        const delivery = await sendInstitutionalEmail({
          to: studentEmail,
          subject: approvedMeta.subject,
          bodyText: approvedMeta.bodyText,
        });
        deliveredViaEmail = delivery.sent;
        channel = delivery.channel;
      }
      studentMessage = pushPortalMessage(store, {
        accountId: id,
        recipientEmail: studentEmail || `@${String(updatedAcc.username)}`,
        senderLabel: CAMPUS_AUTHORIZATION_EMAIL,
        kind: 'account_authorized',
        subject: approvedMeta.subject,
        bodyText: approvedMeta.bodyText,
        deliveryChannel: channel,
        deliveredByEmail: deliveredViaEmail,
      });
      updatedAcc.emailDispatchStatus = 'sent';
      updatedAcc.lastEmailedAt = now;
    } else if (studentEmail) {
      studentMessage = pushPortalMessage(store, {
        accountId: id,
        recipientEmail: studentEmail,
        senderLabel: CAMPUS_AUTHORIZATION_EMAIL,
        kind: 'account_rejected',
        subject: 'AEUR Campus Nacala · Pedido de Ligação Online Recusado',
        bodyText: `A ligação online de ${String(updatedAcc.fullName || '')} foi recusada por ${authorizerLabel}. Contacte a coordenação através de ${CAMPUS_AUTHORIZATION_EMAIL} para mais informações.`,
        deliveryChannel: 'portal_inbox',
        deliveredByEmail: false,
      });
    }

    store.registeredAccounts[idx] = updatedAcc;

    pushLog(store, {
      action: 'authorization',
      actorUid:
        campusAuth || isCampusFirebase
          ? CAMPUS_AUTHORIZATION_EMAIL
          : adminSess!.adminId,
      actorName: authorizerLabel,
      targetType: 'account',
      targetId: id,
      targetLabel: `Ligação Online · @${String(updatedAcc.username)}`,
      details:
        decision === 'approve'
          ? `Ligação online autorizada por ${authorizerLabel} e confirmação enviada ao utilizador`
          : `Ligação online recusada por ${authorizerLabel}`,
    });

    saveStore(store);
    res.json({
      account: store.registeredAccounts[idx],
      deliveredViaEmail,
      channel,
      studentMessage,
    });
  });

  app.get('/api/portal/accounts/me', (req, res) => {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Sessão de utilizador necessária.' });
      return;
    }
    const verified = verifyUserToken(authHeader.slice(7).trim());
    if (!verified) {
      res.status(401).json({ error: 'Sessão expirada.' });
      return;
    }
    const store = loadStore();
    const account = store.registeredAccounts.find(
      (a) => a.id === verified.accountId
    );
    if (!account) {
      res.status(404).json({ error: 'Conta não encontrada.' });
      return;
    }
    res.json({ account });
  });

  app.post('/api/portal/accounts/change-password', (req, res) => {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Sessão de utilizador necessária.' });
      return;
    }
    const verified = verifyUserToken(authHeader.slice(7).trim());
    if (!verified) {
      res.status(401).json({ error: 'Sessão expirada.' });
      return;
    }
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (newPassword.length < 6) {
      res.status(400).json({ error: 'A nova senha deve ter pelo menos 6 caracteres.' });
      return;
    }

    const store = loadStore();
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(newPassword, salt);
    store.userCredentials[verified.username] = {
      username: verified.username,
      salt,
      passwordHash,
    };
    saveStore(store);
    res.json({ ok: true });
  });

  // Admin-assisted Account Recovery (Admin views username/details & issues a new temporary password securely hashed)
  app.post('/api/admin/accounts/:id/reset-password', requireAdminAuth, (req: AuthedRequest, res) => {
    const id = clampString(req.params.id, 128);
    const customPassword =
      typeof req.body?.customPassword === 'string' ? req.body.customPassword.trim() : '';

    if (customPassword && customPassword.length < 6) {
      res.status(400).json({
        error: 'A senha de recuperação deve ter pelo menos 6 caracteres.',
      });
      return;
    }

    const store = loadStore();
    const accIdx = store.registeredAccounts.findIndex((a) => String(a.id) === id);
    if (accIdx < 0) {
      res.status(404).json({ error: 'Conta de utilizador não encontrada.' });
      return;
    }

    const account = store.registeredAccounts[accIdx];
    const username = String(account.username || '').toLowerCase();
    if (!username) {
      res.status(400).json({ error: 'Identificador de utilizador inválido.' });
      return;
    }

    const tempPassword =
      customPassword ||
      `AEUR-${crypto.randomInt(1000, 9999)}${String.fromCharCode(
        65 + crypto.randomInt(0, 26)
      )}${String.fromCharCode(65 + crypto.randomInt(0, 26))}`;

    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(tempPassword, salt);
    store.userCredentials[username] = { username, salt, passwordHash };

    const now = new Date().toISOString();
    store.registeredAccounts[accIdx] = {
      ...account,
      authProtected: true,
      updatedAt: now,
    };

    pushLog(store, {
      action: 'authorization',
      actorUid: req.adminSession!.adminId,
      actorName: `${req.adminSession!.fullName} (${req.adminSession!.cargo})`,
      targetType: 'account',
      targetId: id,
      targetLabel: `Recuperação de acesso · @${username}`,
      details: `${req.adminSession!.cargo} redefiniu a senha de recuperação para ${String(
        account.fullName || username
      )}`,
    });

    saveStore(store);
    res.json({
      account: store.registeredAccounts[accIdx],
      temporaryPassword: tempPassword,
    });
  });

  // --- Public Portal Read Routes ---
  app.get('/api/portal/public', (_req, res) => {
    const store = loadStore();
    res.json({
      certificates: store.certificates.filter((c) => c.isPublic === true),
      repositoryDocs: store.repositoryDocs.filter((d) => d.visibility === 'public'),
    });
  });

  app.get('/api/portal/certificates/search', (req, res) => {
    const q = clampString(req.query?.q, 120).toLowerCase();
    const store = loadStore();
    if (!q) {
      res.json({ certificates: [] });
      return;
    }
    const matches = store.certificates.filter((c) => {
      if (c.isPublic !== true) return false;
      const code = String(c.verificationCode || '').toLowerCase();
      const name = String(c.studentName || '').toLowerCase();
      const num = String(c.studentNumber || '').toLowerCase();
      return code.includes(q) || name.includes(q) || num.includes(q);
    });
    res.json({ certificates: matches });
  });

  app.post('/api/portal/logs', (req, res) => {
    const action = clampString(req.body?.action, 32);
    const allowedActions = ['search', 'verify', 'download', 'login', 'account_register'];
    if (!allowedActions.includes(action)) {
      res.status(400).json({ error: 'Ação de log não permitida.' });
      return;
    }
    const store = loadStore();
    pushLog(store, {
      action,
      actorUid: clampString(req.body?.actorUid, 128) || 'guest',
      actorName: clampString(req.body?.actorName, 120),
      actorEmail: clampString(req.body?.actorEmail, 254),
      targetType: clampString(req.body?.targetType, 32) || 'certificate',
      targetId: clampString(req.body?.targetId, 128),
      targetLabel: clampString(req.body?.targetLabel, 200) || 'Consulta',
      categoryCode: clampString(req.body?.categoryCode, 8),
      details: clampString(req.body?.details, 400),
    });
    saveStore(store);
    res.json({ ok: true });
  });

  // --- Protected Admin Routes ---
  app.get('/api/admin/dashboard', requireAdminAuth, (_req, res) => {
    const store = loadStore();
    res.json({
      certificates: store.certificates,
      students: store.students,
      repositoryDocs: store.repositoryDocs,
      permissions: store.permissions,
      templates: store.templates,
      accessLogs: store.accessLogs,
      registeredAccounts: store.registeredAccounts,
      certificateRequests: store.certificateRequests,
      driveExportRequests: store.driveExportRequests,
      portalMessages: store.portalMessages,
    });
  });

  // Direct Certificate Issuance: ONLY Supreme Admin (AEUR-COORD-01)
  app.post(
    '/api/admin/certificates',
    requireAdminAuth,
    requireSupremeAdmin,
    (req: AuthedRequest, res) => {
      const store = loadStore();
      const verificationCode = clampString(req.body?.verificationCode, 48).toUpperCase();
      const studentName = clampString(req.body?.studentName, 150);
      if (!verificationCode || !studentName) {
        res.status(400).json({ error: 'Código de verificação e nome são obrigatórios.' });
        return;
      }

      const cert = {
        id: verificationCode.replace(/[^a-zA-Z0-9_-]/g, ''),
        verificationCode,
        studentName,
        studentNameLower: studentName.toLowerCase(),
        studentNumber: clampString(req.body?.studentNumber, 40) || undefined,
        categoryCode: clampString(req.body?.categoryCode, 8) || '01',
        categoryName: clampString(req.body?.categoryName, 120) || 'Participação',
        eventTitle: clampString(req.body?.eventTitle, 200) || 'Evento AEUR',
        issueDate: clampString(req.body?.issueDate, 32) || new Date().toISOString().slice(0, 10),
        status: clampString(req.body?.status, 32) || 'Disponível',
        fileType: clampString(req.body?.fileType, 16) || 'pdf',
        templateName: clampString(req.body?.templateName, 150) || undefined,
        workloadHours: clampString(req.body?.workloadHours, 32) || undefined,
        driveFileId: clampString(req.body?.driveFileId, 128) || undefined,
        driveWebViewLink: clampString(req.body?.driveWebViewLink, 500) || undefined,
        driveDownloadLink: clampString(req.body?.driveDownloadLink, 500) || undefined,
        isPublic: req.body?.isPublic !== false,
        createdBy: req.adminSession?.fullName || 'Coordenador',
        approvedBy: req.adminSession?.adminId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const idx = store.certificates.findIndex((c) => c.id === cert.id);
      if (idx >= 0) {
        store.certificates[idx] = cert;
      } else {
        store.certificates.unshift(cert);
      }
      saveStore(store);
      res.json({ certificate: cert });
    }
  );

  // Batch Certificate Request (Zélia & Achime submit for Coordinator Pedro's authorization)
  app.post('/api/admin/certificate-requests', requireAdminAuth, (req: AuthedRequest, res) => {
    const admin = req.adminSession!;
    const rawCerts = Array.isArray(req.body?.certificates) ? req.body.certificates : [];
    if (rawCerts.length === 0) {
      res.status(400).json({ error: 'Inclua pelo menos um certificado no pedido.' });
      return;
    }

    const sanitizedCerts = rawCerts.slice(0, 200).map((c: Record<string, unknown>) => {
      const code = clampString(c.verificationCode, 48).toUpperCase();
      const name = clampString(c.studentName, 150);
      return {
        id: code.replace(/[^a-zA-Z0-9_-]/g, ''),
        verificationCode: code,
        studentName: name,
        studentNameLower: name.toLowerCase(),
        studentNumber: clampString(c.studentNumber, 40) || undefined,
        categoryCode: clampString(c.categoryCode, 8) || '01',
        categoryName: clampString(c.categoryName, 120) || 'Participação',
        eventTitle: clampString(c.eventTitle, 200) || 'Evento AEUR',
        issueDate: clampString(c.issueDate, 32) || new Date().toISOString().slice(0, 10),
        status: 'Em Processamento',
        fileType: clampString(c.fileType, 16) || 'pdf',
        templateName: clampString(c.templateName, 150) || undefined,
        workloadHours: clampString(c.workloadHours, 32) || undefined,
        isPublic: false,
        createdBy: admin.fullName,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    });

    const store = loadStore();
    const requestRecord = {
      id: `creq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      requestedById: admin.adminId,
      requestedByName: admin.fullName,
      requestedByCargo: admin.cargo,
      sourceMode: req.body?.sourceMode === 'excel' ? 'excel' : 'database',
      outputFormat: req.body?.outputFormat === 'docx' ? 'docx' : 'pdf',
      templateName: clampString(req.body?.templateName, 150) || undefined,
      status: 'pending_coordinator',
      certificates: sanitizedCerts,
      createdAt: new Date().toISOString(),
    };

    store.certificateRequests.unshift(requestRecord);
    pushLog(store, {
      action: 'authorization',
      actorUid: admin.adminId,
      actorName: `${admin.fullName} (${admin.cargo})`,
      targetType: 'authorization',
      targetId: requestRecord.id,
      targetLabel: `Pedido de emissão (${sanitizedCerts.length} certificados)`,
      details: `${admin.cargo} solicitou autorização do Coordenador Pedro Julião da Costa Nobre Júnior`,
    });
    saveStore(store);

    res.json({ request: requestRecord });
  });

  // Coordinator Approval of Certificate Request (Pedro Only)
  app.post(
    '/api/admin/certificate-requests/:id/approve',
    requireAdminAuth,
    requireSupremeAdmin,
    (req: AuthedRequest, res) => {
      const store = loadStore();
      const id = clampString(req.params.id, 128);
      const idx = store.certificateRequests.findIndex((r) => r.id === id);
      if (idx < 0) {
        res.status(404).json({ error: 'Pedido de emissão não encontrado.' });
        return;
      }

      const reqItem = store.certificateRequests[idx];
      const driveResults = Array.isArray(req.body?.driveResults)
        ? (req.body.driveResults as Array<Record<string, string>>)
        : [];
      const certs = Array.isArray(reqItem.certificates)
        ? (reqItem.certificates as Array<Record<string, unknown>>)
        : [];

      const now = new Date().toISOString();
      const publishedCerts: Array<Record<string, unknown>> = [];

      certs.forEach((cert, i) => {
        const driveInfo = driveResults[i] || {};
        const published: Record<string, unknown> = {
          ...cert,
          status: 'Disponível',
          isPublic: true,
          approvedBy: req.adminSession!.fullName,
          driveFileId: driveInfo.driveFileId || cert.driveFileId,
          driveWebViewLink: driveInfo.driveWebViewLink || cert.driveWebViewLink,
          driveDownloadLink: driveInfo.driveDownloadLink || cert.driveDownloadLink,
          updatedAt: now,
        };
        const existingCertIdx = store.certificates.findIndex((c) => c.id === published.id);
        if (existingCertIdx >= 0) store.certificates[existingCertIdx] = published;
        else store.certificates.unshift(published);
        publishedCerts.push(published);

        if (published.studentNumber || published.studentName) {
          const stdIdx = store.students.findIndex(
            (s) =>
              (published.studentNumber && s.studentNumber === published.studentNumber) ||
              String(s.fullName || '').toLowerCase() ===
                String(published.studentName || '').toLowerCase()
          );
          if (stdIdx >= 0) {
            store.students[stdIdx].emissionStatus = 'Disponível';
            store.students[stdIdx].verificationCode = published.verificationCode;
            store.students[stdIdx].updatedAt = now;
          }
        }
      });

      store.certificateRequests[idx] = {
        ...reqItem,
        status: 'approved',
        reviewedBy: req.adminSession!.fullName,
        reviewedAt: now,
        reviewNotes: clampString(req.body?.reviewNotes, 300) || 'Autorizado pelo Coordenador',
        certificates: publishedCerts,
      };

      pushLog(store, {
        action: 'authorization',
        actorUid: req.adminSession!.adminId,
        actorName: `${req.adminSession!.fullName} (${req.adminSession!.cargo})`,
        targetType: 'authorization',
        targetId: id,
        targetLabel: `Aprovação de ${publishedCerts.length} certificado(s) de ${String(
          reqItem.requestedByName || ''
        )}`,
        details: 'Publicado no repositório oficial pelo Coordenador',
      });

      saveStore(store);
      res.json({
        request: store.certificateRequests[idx],
        publishedCertificates: publishedCerts,
      });
    }
  );

  // Coordinator Rejection of Certificate Request (Pedro Only)
  app.post(
    '/api/admin/certificate-requests/:id/reject',
    requireAdminAuth,
    requireSupremeAdmin,
    (req: AuthedRequest, res) => {
      const store = loadStore();
      const id = clampString(req.params.id, 128);
      const idx = store.certificateRequests.findIndex((r) => r.id === id);
      if (idx < 0) {
        res.status(404).json({ error: 'Pedido de emissão não encontrado.' });
        return;
      }

      const now = new Date().toISOString();
      const reason = clampString(req.body?.reviewNotes, 300) || 'Recusado pelo Coordenador';
      store.certificateRequests[idx] = {
        ...store.certificateRequests[idx],
        status: 'rejected',
        reviewedBy: req.adminSession!.fullName,
        reviewedAt: now,
        reviewNotes: reason,
      };

      pushLog(store, {
        action: 'authorization',
        actorUid: req.adminSession!.adminId,
        actorName: `${req.adminSession!.fullName} (${req.adminSession!.cargo})`,
        targetType: 'authorization',
        targetId: id,
        targetLabel: `Pedido recusado (${String(
          store.certificateRequests[idx].requestedByName || ''
        )})`,
        details: reason,
      });

      saveStore(store);
      res.json({ request: store.certificateRequests[idx] });
    }
  );

  // --- Drive Export Authorization Requests (Registered Accounts -> Google Drive) ---
  app.post('/api/admin/drive-requests', requireAdminAuth, (req: AuthedRequest, res) => {
    const admin = req.adminSession!;
    const accountIds = Array.isArray(req.body?.accountIds)
      ? req.body.accountIds.slice(0, 500).map((id: unknown) => clampString(id, 128)).filter(Boolean)
      : [];
    if (accountIds.length === 0) {
      res.status(400).json({ error: 'Selecione pelo menos uma conta registada.' });
      return;
    }

    const store = loadStore();
    const now = new Date().toISOString();
    const isSupreme = admin.authority === 'supreme';

    const requestRecord: Record<string, unknown> = {
      id: `dreq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      requestedById: admin.adminId,
      requestedByName: admin.fullName,
      requestedByCargo: admin.cargo,
      accountIds,
      accountCount: accountIds.length,
      notes: clampString(req.body?.notes, 300) || undefined,
      status: isSupreme && req.body?.driveFileId ? 'sent_to_drive' : isSupreme ? 'approved' : 'pending_coordinator',
      reviewedBy: isSupreme ? admin.fullName : undefined,
      reviewedAt: isSupreme ? now : undefined,
      driveFileId: isSupreme ? clampString(req.body?.driveFileId, 128) || undefined : undefined,
      driveWebViewLink: isSupreme
        ? clampString(req.body?.driveWebViewLink, 500) || undefined
        : undefined,
      createdAt: now,
    };

    store.driveExportRequests.unshift(requestRecord);

    store.registeredAccounts = store.registeredAccounts.map((acc) => {
      if (!accountIds.includes(String(acc.id))) return acc;
      return {
        ...acc,
        driveExportStatus: requestRecord.status === 'sent_to_drive'
          ? 'sent_to_drive'
          : requestRecord.status === 'approved'
            ? 'approved'
            : 'pending_approval',
        driveFileId: requestRecord.driveFileId || acc.driveFileId,
        driveWebViewLink: requestRecord.driveWebViewLink || acc.driveWebViewLink,
        updatedAt: now,
      };
    });

    pushLog(store, {
      action: 'authorization',
      actorUid: admin.adminId,
      actorName: `${admin.fullName} (${admin.cargo})`,
      targetType: 'account',
      targetId: String(requestRecord.id),
      targetLabel: `Envio de ${accountIds.length} conta(s) para o Google Drive`,
      details:
        requestRecord.status === 'sent_to_drive'
          ? 'Enviado diretamente ao Google Drive pelo Coordenador'
          : `${admin.cargo} solicitou autorização ao Coordenador para envio via Google Drive`,
    });

    saveStore(store);
    res.json({ request: requestRecord });
  });

  app.post(
    '/api/admin/drive-requests/:id/approve',
    requireAdminAuth,
    requireSupremeAdmin,
    (req: AuthedRequest, res) => {
      const store = loadStore();
      const id = clampString(req.params.id, 128);
      const idx = store.driveExportRequests.findIndex((r) => r.id === id);
      if (idx < 0) {
        res.status(404).json({ error: 'Pedido de envio ao Google Drive não encontrado.' });
        return;
      }

      const now = new Date().toISOString();
      const driveFileId = clampString(req.body?.driveFileId, 128) || undefined;
      const driveWebViewLink = clampString(req.body?.driveWebViewLink, 500) || undefined;
      const nextStatus = driveFileId ? 'sent_to_drive' : 'approved';
      const accountIds = Array.isArray(store.driveExportRequests[idx].accountIds)
        ? (store.driveExportRequests[idx].accountIds as string[])
        : [];

      store.driveExportRequests[idx] = {
        ...store.driveExportRequests[idx],
        status: nextStatus,
        reviewedBy: req.adminSession!.fullName,
        reviewedAt: now,
        reviewNotes:
          clampString(req.body?.reviewNotes, 300) ||
          (driveFileId ? 'Autorizado e enviado ao Google Drive' : 'Autorizado pelo Coordenador'),
        driveFileId: driveFileId || store.driveExportRequests[idx].driveFileId,
        driveWebViewLink:
          driveWebViewLink || store.driveExportRequests[idx].driveWebViewLink,
      };

      store.registeredAccounts = store.registeredAccounts.map((acc) => {
        if (!accountIds.includes(String(acc.id))) return acc;
        return {
          ...acc,
          driveExportStatus: nextStatus,
          driveFileId: driveFileId || acc.driveFileId,
          driveWebViewLink: driveWebViewLink || acc.driveWebViewLink,
          updatedAt: now,
        };
      });

      pushLog(store, {
        action: 'authorization',
        actorUid: req.adminSession!.adminId,
        actorName: `${req.adminSession!.fullName} (${req.adminSession!.cargo})`,
        targetType: 'account',
        targetId: id,
        targetLabel: `Autorização Drive · ${accountIds.length} conta(s)`,
        details:
          nextStatus === 'sent_to_drive'
            ? 'Autorizado pelo Coordenador e enviado ao Google Drive oficial'
            : 'Autorizado pelo Coordenador (aguardando sincronização Drive)',
      });

      saveStore(store);
      res.json({ request: store.driveExportRequests[idx] });
    }
  );

  app.post(
    '/api/admin/drive-requests/:id/reject',
    requireAdminAuth,
    requireSupremeAdmin,
    (req: AuthedRequest, res) => {
      const store = loadStore();
      const id = clampString(req.params.id, 128);
      const idx = store.driveExportRequests.findIndex((r) => r.id === id);
      if (idx < 0) {
        res.status(404).json({ error: 'Pedido não encontrado.' });
        return;
      }
      const now = new Date().toISOString();
      const accountIds = Array.isArray(store.driveExportRequests[idx].accountIds)
        ? (store.driveExportRequests[idx].accountIds as string[])
        : [];
      const reason = clampString(req.body?.reviewNotes, 300) || 'Recusado pelo Coordenador';

      store.driveExportRequests[idx] = {
        ...store.driveExportRequests[idx],
        status: 'rejected',
        reviewedBy: req.adminSession!.fullName,
        reviewedAt: now,
        reviewNotes: reason,
      };

      store.registeredAccounts = store.registeredAccounts.map((acc) => {
        if (!accountIds.includes(String(acc.id))) return acc;
        return { ...acc, driveExportStatus: 'rejected', updatedAt: now };
      });

      pushLog(store, {
        action: 'authorization',
        actorUid: req.adminSession!.adminId,
        actorName: `${req.adminSession!.fullName} (${req.adminSession!.cargo})`,
        targetType: 'account',
        targetId: id,
        targetLabel: `Envio ao Drive recusado`,
        details: reason,
      });

      saveStore(store);
      res.json({ request: store.driveExportRequests[idx] });
    }
  );

  app.post('/api/admin/students', requireAdminAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const studentNumber = clampString(req.body?.studentNumber, 40);
    const fullName = clampString(req.body?.fullName, 150);
    if (!studentNumber || !fullName) {
      res.status(400).json({ error: 'Número de estudante e nome completo são obrigatórios.' });
      return;
    }

    const id =
      clampString(req.body?.id, 128) ||
      `std_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const record = {
      id,
      studentNumber,
      fullName,
      phone: clampString(req.body?.phone, 32) || undefined,
      email: clampString(req.body?.email, 254) || undefined,
      course: clampString(req.body?.course, 120) || undefined,
      categoryCode: clampString(req.body?.categoryCode, 8) || '01',
      eventTitle: clampString(req.body?.eventTitle, 200) || 'Atividade Académica',
      emissionStatus: clampString(req.body?.emissionStatus, 32) || 'Pendente',
      verificationCode: clampString(req.body?.verificationCode, 48) || undefined,
      notes: clampString(req.body?.notes, 500) || undefined,
      updatedBy: req.adminSession?.fullName || 'admin',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const idx = store.students.findIndex((s) => s.id === id);
    if (idx >= 0) {
      store.students[idx] = { ...store.students[idx], ...record };
    } else {
      store.students.unshift(record);
    }

    if (record.verificationCode) {
      const certIdx = store.certificates.findIndex(
        (c) => c.verificationCode === record.verificationCode
      );
      if (certIdx >= 0) {
        store.certificates[certIdx].status = record.emissionStatus;
        store.certificates[certIdx].updatedAt = new Date().toISOString();
      }
    }

    saveStore(store);
    res.json({ student: record });
  });

  app.patch('/api/admin/students/:id/status', requireAdminAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const id = clampString(req.params.id, 128);
    const emissionStatus = clampString(req.body?.emissionStatus, 32);
    const idx = store.students.findIndex((s) => s.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Estudante não encontrado.' });
      return;
    }
    store.students[idx].emissionStatus = emissionStatus;
    store.students[idx].updatedBy = req.adminSession?.fullName || 'admin';
    store.students[idx].updatedAt = new Date().toISOString();

    const code = String(store.students[idx].verificationCode || '');
    if (code) {
      const certIdx = store.certificates.findIndex((c) => c.verificationCode === code);
      if (certIdx >= 0) {
        store.certificates[certIdx].status = emissionStatus;
        store.certificates[certIdx].updatedAt = new Date().toISOString();
      }
    }

    pushLog(store, {
      action: 'status_update',
      actorUid: req.adminSession!.adminId,
      actorName: `${req.adminSession!.fullName} (${req.adminSession!.cargo})`,
      targetType: 'student',
      targetId: id,
      targetLabel: `${store.students[idx].fullName} (${store.students[idx].studentNumber})`,
      details: `Status atualizado para "${emissionStatus}"`,
    });

    saveStore(store);
    res.json({ student: store.students[idx] });
  });

  app.delete('/api/admin/students/:id', requireAdminAuth, (req, res) => {
    const store = loadStore();
    const id = clampString(req.params.id, 128);
    store.students = store.students.filter((s) => s.id !== id);
    saveStore(store);
    res.json({ ok: true });
  });

  app.post('/api/admin/docs', requireAdminAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const id =
      clampString(req.body?.id, 128) ||
      `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const record = {
      id,
      title: clampString(req.body?.title, 200) || 'Documento',
      description: clampString(req.body?.description, 500) || undefined,
      categoryCode: clampString(req.body?.categoryCode, 8) || '00',
      fileType: clampString(req.body?.fileType, 16) || 'pdf',
      fileName: clampString(req.body?.fileName, 200) || 'documento.pdf',
      driveFileId: clampString(req.body?.driveFileId, 128) || undefined,
      driveWebViewLink: clampString(req.body?.driveWebViewLink, 500) || undefined,
      driveDownloadLink: clampString(req.body?.driveDownloadLink, 500) || undefined,
      visibility: clampString(req.body?.visibility, 24) || 'public',
      allowDownload: req.body?.allowDownload !== false,
      uploadedBy: req.adminSession?.fullName || 'admin',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    store.repositoryDocs.unshift(record);
    saveStore(store);
    res.json({ document: record });
  });

  app.delete('/api/admin/docs/:id', requireAdminAuth, (req, res) => {
    const store = loadStore();
    const id = clampString(req.params.id, 128);
    store.repositoryDocs = store.repositoryDocs.filter((d) => d.id !== id);
    store.permissions = store.permissions.filter((p) => p.docId !== id);
    saveStore(store);
    res.json({ ok: true });
  });

  app.post('/api/admin/permissions', requireAdminAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const docId = clampString(req.body?.docId, 128);
    const visibility = clampString(req.body?.visibility, 24) || 'public';
    const allowDownload = req.body?.allowDownload !== false;
    const allowedEmails = Array.isArray(req.body?.allowedEmails)
      ? req.body.allowedEmails.slice(0, 20).map((e: unknown) => clampString(e, 254))
      : [];

    const perm = {
      id: docId,
      docId,
      docTitle: clampString(req.body?.docTitle, 200),
      driveFileId: clampString(req.body?.driveFileId, 128) || undefined,
      visibility,
      allowDownload,
      allowedEmails,
      updatedBy: req.adminSession?.fullName || 'admin',
      updatedAt: new Date().toISOString(),
    };
    const idx = store.permissions.findIndex((p) => p.docId === docId);
    if (idx >= 0) store.permissions[idx] = perm;
    else store.permissions.unshift(perm);

    const docIdx = store.repositoryDocs.findIndex((d) => d.id === docId);
    if (docIdx >= 0) {
      store.repositoryDocs[docIdx].visibility = visibility;
      store.repositoryDocs[docIdx].allowDownload = allowDownload;
    }

    pushLog(store, {
      action: 'permission_change',
      actorUid: req.adminSession!.adminId,
      actorName: `${req.adminSession!.fullName} (${req.adminSession!.cargo})`,
      targetType: 'permission',
      targetId: docId,
      targetLabel: perm.docTitle || docId,
      details: `Visibilidade: ${visibility} · Download: ${allowDownload ? 'Permitido' : 'Bloqueado'}`,
    });

    saveStore(store);
    res.json({ permission: perm });
  });

  app.post('/api/admin/logs', requireAdminAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    pushLog(store, {
      action: clampString(req.body?.action, 32) || 'certificate_issue',
      actorUid: req.adminSession!.adminId,
      actorName: `${req.adminSession!.fullName} (${req.adminSession!.cargo})`,
      targetType: clampString(req.body?.targetType, 32) || 'certificate',
      targetId: clampString(req.body?.targetId, 128),
      targetLabel: clampString(req.body?.targetLabel, 200) || 'Ação Administrativa',
      categoryCode: clampString(req.body?.categoryCode, 8),
      details: clampString(req.body?.details, 400),
    });
    saveStore(store);
    res.json({ log: store.accessLogs[0] });
  });

  // --- Vite Dev Middleware / Static Production ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AEUR Campus Nacala server running on port ${PORT}`);
  });
}

void startServer();
