import {
  AccessLogRecord,
  AdminSessionInfo,
  CertificateIssuanceRequest,
  CertificateRecord,
  DocumentPermissionRecord,
  DriveExportRequest,
  EmissionStatus,
  PortalMessageRecord,
  RegisteredAccountRecord,
  RepositoryDocRecord,
  StudentRecord,
} from '../types/repository';

export interface AdminStatusSummary {
  totalAuthorizedAdmins: number;
  configuredCount: number;
}

export class AdminSetupRequiredError extends Error {
  fullName: string;
  cargo: string;
  constructor(message: string, fullName: string, cargo: string) {
    super(message);
    this.fullName = fullName;
    this.cargo = cargo;
  }
}

export async function fetchAdminAuthStatus(): Promise<AdminStatusSummary> {
  const res = await fetch('/api/admin/status');
  if (!res.ok) {
    throw new Error('Não foi possível verificar o estado administrativo.');
  }
  return res.json();
}

export async function claimInitialAdmin(
  adminId: string,
  password: string
): Promise<{ token: string; admin: AdminSessionInfo }> {
  const res = await fetch('/api/admin/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ adminId, password }),
  });
  const data = (await res.json()) as {
    token?: string;
    admin?: AdminSessionInfo;
    error?: string;
  };
  if (!res.ok || !data.token || !data.admin) {
    throw new Error(data.error || 'Erro ao configurar senha administrativa.');
  }
  return { token: data.token, admin: data.admin };
}

export async function loginAdminWithPassword(
  adminId: string,
  password: string
): Promise<{ token: string; admin: AdminSessionInfo }> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ adminId, password }),
  });
  const data = (await res.json()) as {
    token?: string;
    admin?: AdminSessionInfo;
    needsInitialSetup?: boolean;
    fullName?: string;
    cargo?: string;
    error?: string;
  };
  if (res.status === 412 && data.needsInitialSetup) {
    throw new AdminSetupRequiredError(
      data.error || 'Defina a sua senha pessoal no primeiro acesso.',
      data.fullName || 'Administrador',
      data.cargo || 'Administração AEUR'
    );
  }
  if (!res.ok || !data.token || !data.admin) {
    throw new Error(data.error || 'ID ou senha inválidos.');
  }
  return { token: data.token, admin: data.admin };
}

export async function checkPortalAccountExists(params: {
  username?: string;
  studentNumber?: string;
  email?: string;
  googleUid?: string;
}): Promise<{
  exists: boolean;
  existing?: {
    id: string;
    username: string;
    fullName: string;
    course?: string;
    studentNumber: string;
    accountType: string;
    onlineAuthStatus?: string;
  };
}> {
  const qs = new URLSearchParams();
  if (params.username) qs.set('username', params.username);
  if (params.studentNumber) qs.set('studentNumber', params.studentNumber);
  if (params.email) qs.set('email', params.email);
  if (params.googleUid) qs.set('googleUid', params.googleUid);
  const res = await fetch(`/api/portal/accounts/check-exists?${qs.toString()}`);
  if (!res.ok) return { exists: false };
  return res.json();
}

export async function registerPortalAccount(payload: {
  id?: string;
  username: string;
  fullName: string;
  course?: string;
  studentNumber?: string;
  email?: string;
  linkedOnlineEmail?: string;
  linkedGoogleUid?: string;
  allowUpdate?: boolean;
  accountType: 'offline' | 'online' | 'offline+online';
  authMethod: string;
  avatarDataUrl?: string;
  password?: string;
}): Promise<{ account: RegisteredAccountRecord; userToken: string }> {
  const res = await fetch('/api/portal/accounts/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    account?: RegisteredAccountRecord;
    userToken?: string;
    error?: string;
  };
  if (!res.ok || !data.account || !data.userToken) {
    throw new Error(data.error || 'Erro ao registar conta no servidor.');
  }
  return { account: data.account, userToken: data.userToken };
}

export async function markAccountEmailDispatched(
  accountId: string,
  authToken: string,
  details?: string
): Promise<RegisteredAccountRecord | null> {
  const res = await fetch(
    `/api/portal/accounts/${encodeURIComponent(accountId)}/email-dispatched`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ details }),
    }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as { account?: RegisteredAccountRecord };
  return data.account || null;
}

export async function dispatchAccountAuthorizationMessages(
  accountId: string,
  options: {
    userToken?: string | null;
    adminToken?: string | null;
    firebaseIdToken?: string | null;
  }
): Promise<{
  ok: boolean;
  deliveredViaEmail: boolean;
  channel: string;
  account: RegisteredAccountRecord;
  messages: PortalMessageRecord[];
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.adminToken) {
    headers.Authorization = `Bearer ${options.adminToken}`;
  } else if (options.userToken) {
    headers.Authorization = `Bearer ${options.userToken}`;
  }
  if (options.firebaseIdToken) {
    headers['X-Firebase-Id-Token'] = options.firebaseIdToken;
  }

  const res = await fetch(
    `/api/portal/accounts/${encodeURIComponent(accountId)}/send-authorization-messages`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
    }
  );
  const data = (await res.json()) as {
    ok?: boolean;
    deliveredViaEmail?: boolean;
    channel?: string;
    account?: RegisteredAccountRecord;
    messages?: PortalMessageRecord[];
    error?: string;
  };
  if (!res.ok || !data.account) {
    throw new Error(
      data.error || 'Não foi possível enviar o pedido de autorização.'
    );
  }
  return {
    ok: Boolean(data.ok),
    deliveredViaEmail: Boolean(data.deliveredViaEmail),
    channel: data.channel || 'portal_inbox',
    account: data.account,
    messages: data.messages || [],
  };
}

export async function fetchAccountPortalMessages(
  accountId: string,
  options: {
    userToken?: string | null;
    adminToken?: string | null;
    firebaseIdToken?: string | null;
  }
): Promise<{
  account: RegisteredAccountRecord | null;
  messages: PortalMessageRecord[];
}> {
  const headers: Record<string, string> = {};
  if (options.adminToken) {
    headers.Authorization = `Bearer ${options.adminToken}`;
  } else if (options.userToken) {
    headers.Authorization = `Bearer ${options.userToken}`;
  }
  if (options.firebaseIdToken) {
    headers['X-Firebase-Id-Token'] = options.firebaseIdToken;
  }
  const res = await fetch(
    `/api/portal/accounts/${encodeURIComponent(accountId)}/messages`,
    { headers }
  );
  if (!res.ok) return { account: null, messages: [] };
  const data = (await res.json()) as {
    account?: RegisteredAccountRecord;
    messages?: PortalMessageRecord[];
  };
  return {
    account: data.account || null,
    messages: data.messages || [],
  };
}

export async function fetchCampusAccountsList(options: {
  adminToken?: string | null;
  campusGoogleToken?: string | null;
  firebaseIdToken?: string | null;
}): Promise<RegisteredAccountRecord[]> {
  const headers: Record<string, string> = {};
  if (options.adminToken) headers.Authorization = `Bearer ${options.adminToken}`;
  if (options.campusGoogleToken) {
    headers['X-Campus-Google-Token'] = options.campusGoogleToken;
  }
  if (options.firebaseIdToken) {
    headers['X-Firebase-Id-Token'] = options.firebaseIdToken;
  }
  const res = await fetch('/api/portal/accounts/campus-pending', { headers });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    registeredAccounts?: RegisteredAccountRecord[];
  };
  return data.registeredAccounts || [];
}

export async function authorizeOnlineAccount(
  accountId: string,
  decision: 'approve' | 'reject',
  options: {
    adminToken?: string | null;
    campusGoogleToken?: string | null;
    firebaseIdToken?: string | null;
  }
): Promise<{
  account: RegisteredAccountRecord;
  deliveredViaEmail: boolean;
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.adminToken) headers.Authorization = `Bearer ${options.adminToken}`;
  if (options.campusGoogleToken) {
    headers['X-Campus-Google-Token'] = options.campusGoogleToken;
  }
  if (options.firebaseIdToken) {
    headers['X-Firebase-Id-Token'] = options.firebaseIdToken;
  }
  const res = await fetch(
    `/api/admin/accounts/${encodeURIComponent(accountId)}/authorize-online`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ decision }),
    }
  );
  const data = (await res.json()) as {
    account?: RegisteredAccountRecord;
    deliveredViaEmail?: boolean;
    error?: string;
  };
  if (!res.ok || !data.account) {
    throw new Error(
      data.error || 'Erro ao atualizar autorização de ligação online.'
    );
  }
  return {
    account: data.account,
    deliveredViaEmail: Boolean(data.deliveredViaEmail),
  };
}

export async function loginPortalAccount(
  username: string,
  password: string
): Promise<{ account: RegisteredAccountRecord; userToken: string }> {
  const res = await fetch('/api/portal/accounts/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = (await res.json()) as {
    account?: RegisteredAccountRecord;
    userToken?: string;
    error?: string;
  };
  if (!res.ok || !data.account || !data.userToken) {
    throw new Error(data.error || 'Credenciais de conta inválidas.');
  }
  return { account: data.account, userToken: data.userToken };
}

export async function changeOwnPortalPassword(
  userToken: string,
  newPassword: string
): Promise<void> {
  const res = await fetch('/api/portal/accounts/change-password', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${userToken}`,
    },
    body: JSON.stringify({ newPassword }),
  });
  const data = (await res.json()) as { ok?: boolean; error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Não foi possível alterar a senha.');
  }
}

export async function resetUserAccountPassword(
  adminToken: string,
  accountId: string,
  customPassword?: string
): Promise<{ account: RegisteredAccountRecord; temporaryPassword: string }> {
  const res = await fetch(
    `/api/admin/accounts/${encodeURIComponent(accountId)}/reset-password`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ customPassword }),
    }
  );
  const data = (await res.json()) as {
    account?: RegisteredAccountRecord;
    temporaryPassword?: string;
    error?: string;
  };
  if (!res.ok || !data.account || !data.temporaryPassword) {
    throw new Error(data.error || 'Erro ao gerar senha de recuperação.');
  }
  return {
    account: data.account,
    temporaryPassword: data.temporaryPassword,
  };
}

export async function fetchServerPublicPortal(): Promise<{
  certificates: CertificateRecord[];
  repositoryDocs: RepositoryDocRecord[];
}> {
  const res = await fetch('/api/portal/public');
  if (!res.ok) return { certificates: [], repositoryDocs: [] };
  return res.json();
}

export async function searchServerCertificates(
  q: string
): Promise<CertificateRecord[]> {
  const res = await fetch(
    `/api/portal/certificates/search?q=${encodeURIComponent(q)}`
  );
  if (!res.ok) return [];
  const data = (await res.json()) as { certificates?: CertificateRecord[] };
  return data.certificates || [];
}

export async function fetchServerAdminDashboard(adminToken: string): Promise<{
  certificates: CertificateRecord[];
  students: StudentRecord[];
  repositoryDocs: RepositoryDocRecord[];
  permissions: DocumentPermissionRecord[];
  accessLogs: AccessLogRecord[];
  registeredAccounts: RegisteredAccountRecord[];
  certificateRequests: CertificateIssuanceRequest[];
  driveExportRequests: DriveExportRequest[];
}> {
  const res = await fetch('/api/admin/dashboard', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  if (!res.ok) {
    throw new Error('Sessão administrativa expirada.');
  }
  return res.json();
}

export async function saveServerCertificate(
  adminToken: string,
  cert: Record<string, unknown>
): Promise<CertificateRecord> {
  const res = await fetch('/api/admin/certificates', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify(cert),
  });
  const data = (await res.json()) as { certificate?: CertificateRecord; error?: string };
  if (!res.ok || !data.certificate) {
    throw new Error(data.error || 'Erro ao guardar certificado no servidor.');
  }
  return data.certificate;
}

export async function submitCertificateIssuanceRequest(
  adminToken: string,
  payload: {
    sourceMode: 'database' | 'excel';
    outputFormat: 'pdf' | 'docx';
    templateName?: string;
    certificates: Array<Record<string, unknown>>;
  }
): Promise<CertificateIssuanceRequest> {
  const res = await fetch('/api/admin/certificate-requests', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    request?: CertificateIssuanceRequest;
    error?: string;
  };
  if (!res.ok || !data.request) {
    throw new Error(data.error || 'Erro ao submeter pedido de autorização.');
  }
  return data.request;
}

export async function approveCertificateIssuanceRequest(
  adminToken: string,
  requestId: string,
  payload?: {
    reviewNotes?: string;
    driveResults?: Array<{
      driveFileId?: string;
      driveWebViewLink?: string;
      driveDownloadLink?: string;
    }>;
  }
): Promise<{
  request: CertificateIssuanceRequest;
  publishedCertificates: CertificateRecord[];
}> {
  const res = await fetch(
    `/api/admin/certificate-requests/${encodeURIComponent(requestId)}/approve`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(payload || {}),
    }
  );
  const data = (await res.json()) as {
    request?: CertificateIssuanceRequest;
    publishedCertificates?: CertificateRecord[];
    error?: string;
  };
  if (!res.ok || !data.request) {
    throw new Error(data.error || 'Erro ao aprovar pedido de emissão.');
  }
  return {
    request: data.request,
    publishedCertificates: data.publishedCertificates || [],
  };
}

export async function rejectCertificateIssuanceRequest(
  adminToken: string,
  requestId: string,
  reviewNotes: string
): Promise<CertificateIssuanceRequest> {
  const res = await fetch(
    `/api/admin/certificate-requests/${encodeURIComponent(requestId)}/reject`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ reviewNotes }),
    }
  );
  const data = (await res.json()) as {
    request?: CertificateIssuanceRequest;
    error?: string;
  };
  if (!res.ok || !data.request) {
    throw new Error(data.error || 'Erro ao recusar pedido.');
  }
  return data.request;
}

export async function submitDriveExportRequest(
  adminToken: string,
  payload: {
    accountIds: string[];
    notes?: string;
    driveFileId?: string;
    driveWebViewLink?: string;
  }
): Promise<DriveExportRequest> {
  const res = await fetch('/api/admin/drive-requests', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    request?: DriveExportRequest;
    error?: string;
  };
  if (!res.ok || !data.request) {
    throw new Error(data.error || 'Erro ao registar pedido para o Google Drive.');
  }
  return data.request;
}

export async function approveDriveExportRequest(
  adminToken: string,
  requestId: string,
  payload?: {
    reviewNotes?: string;
    driveFileId?: string;
    driveWebViewLink?: string;
  }
): Promise<DriveExportRequest> {
  const res = await fetch(
    `/api/admin/drive-requests/${encodeURIComponent(requestId)}/approve`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(payload || {}),
    }
  );
  const data = (await res.json()) as {
    request?: DriveExportRequest;
    error?: string;
  };
  if (!res.ok || !data.request) {
    throw new Error(data.error || 'Erro ao autorizar envio ao Google Drive.');
  }
  return data.request;
}

export async function rejectDriveExportRequest(
  adminToken: string,
  requestId: string,
  reviewNotes: string
): Promise<DriveExportRequest> {
  const res = await fetch(
    `/api/admin/drive-requests/${encodeURIComponent(requestId)}/reject`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ reviewNotes }),
    }
  );
  const data = (await res.json()) as {
    request?: DriveExportRequest;
    error?: string;
  };
  if (!res.ok || !data.request) {
    throw new Error(data.error || 'Erro ao recusar envio ao Drive.');
  }
  return data.request;
}

export async function saveServerStudent(
  adminToken: string,
  student: Record<string, unknown>
): Promise<StudentRecord> {
  const res = await fetch('/api/admin/students', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify(student),
  });
  const data = (await res.json()) as { student?: StudentRecord; error?: string };
  if (!res.ok || !data.student) {
    throw new Error(data.error || 'Erro ao guardar estudante no servidor.');
  }
  return data.student;
}

export async function updateServerStudentStatus(
  adminToken: string,
  id: string,
  emissionStatus: EmissionStatus
): Promise<void> {
  const res = await fetch(`/api/admin/students/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ emissionStatus }),
  });
  if (!res.ok) {
    throw new Error('Erro ao atualizar status no servidor.');
  }
}

export async function deleteServerStudent(
  adminToken: string,
  id: string
): Promise<void> {
  await fetch(`/api/admin/students/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
}

export async function saveServerDocument(
  adminToken: string,
  docItem: Record<string, unknown>
): Promise<RepositoryDocRecord> {
  const res = await fetch('/api/admin/docs', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify(docItem),
  });
  const data = (await res.json()) as { document?: RepositoryDocRecord; error?: string };
  if (!res.ok || !data.document) {
    throw new Error(data.error || 'Erro ao registar documento no servidor.');
  }
  return data.document;
}

export async function deleteServerDocument(
  adminToken: string,
  id: string
): Promise<void> {
  await fetch(`/api/admin/docs/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
}

export async function saveServerPermission(
  adminToken: string,
  payload: Record<string, unknown>
): Promise<void> {
  await fetch('/api/admin/permissions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify(payload),
  });
}

export async function sendServerAuditLog(
  adminToken: string | null,
  payload: Record<string, unknown>
): Promise<void> {
  if (adminToken) {
    await fetch('/api/admin/logs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(payload),
    }).catch(() => undefined);
    return;
  }
  await fetch('/api/portal/logs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => undefined);
}
