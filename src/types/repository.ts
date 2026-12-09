export type CategoryCode = '00' | '01' | '02' | '03' | '04' | '05' | '06' | '07';

export type EmissionStatus =
  | 'Pendente'
  | 'Em Processamento'
  | 'Emitido'
  | 'Disponível'
  | 'Entregue'
  | 'Revogado';

export type DocumentVisibility = 'public' | 'authenticated' | 'admin';

export type LogActionType =
  | 'search'
  | 'verify'
  | 'download'
  | 'upload'
  | 'permission_change'
  | 'status_update'
  | 'certificate_issue'
  | 'login'
  | 'account_register'
  | 'authorization';

export type AdminUniqueId = 'AEUR-COORD-01' | 'AEUR-VICE-02' | 'AEUR-SEC-03';
export type AdminAuthorityLevel = 'supreme' | 'standard';
export type AdminRoleSlug = 'coordinator' | 'vice_coordinator' | 'secretary';

export interface AuthorizedAdminProfile {
  id: AdminUniqueId;
  fullName: string;
  cargo: string;
  roleSlug: AdminRoleSlug;
  authority: AdminAuthorityLevel;
  description: string;
}

export const AUTHORIZED_ADMINS: AuthorizedAdminProfile[] = [
  {
    id: 'AEUR-COORD-01',
    fullName: 'Pedro Julião da Costa Nobre Júnior',
    cargo: 'Coordenador da Associação dos Estudantes',
    roleSlug: 'coordinator',
    authority: 'supreme',
    description:
      'Autoridade máxima para emissão direta de certificados no repositório e aprovação de solicitações da Vice-Coordenação e Secretaria.',
  },
  {
    id: 'AEUR-VICE-02',
    fullName: 'Zélia Muze Langa',
    cargo: 'Vice-Coordenadora',
    roleSlug: 'vice_coordinator',
    authority: 'standard',
    description:
      'Prepara emissões de certificados e envia pedidos de autorização ao Coordenador para publicação no repositório e Google Drive.',
  },
  {
    id: 'AEUR-SEC-03',
    fullName: 'Achime Shaira Narciso Nhanombe',
    cargo: 'Secretaria',
    roleSlug: 'secretary',
    authority: 'standard',
    description:
      'Gere o registo académico, contas e pedidos de emissão sujeitos à autorização do Coordenador.',
  },
];

export function getAuthorizedAdminById(id: string | null | undefined): AuthorizedAdminProfile | null {
  if (!id) return null;
  const normalized = id.trim().toUpperCase();
  return AUTHORIZED_ADMINS.find((a) => a.id === normalized) ?? null;
}

export interface AdminSessionInfo {
  adminId: AdminUniqueId;
  fullName: string;
  cargo: string;
  roleSlug: AdminRoleSlug;
  authority: AdminAuthorityLevel;
}

export interface RepositoryCategory {
  code: CategoryCode;
  title: string;
  shortTitle: string;
  description: string;
  driveFolderPattern: string;
}

export const ROOT_DRIVE_FOLDER_ID = '1TTQI-mBzf1NX3M0A3KEnEvsPtjUCnqnI';
export const ROOT_DRIVE_FOLDER_URL = `https://drive.google.com/drive/folders/${ROOT_DRIVE_FOLDER_ID}`;
export const WHATSAPP_COORDINATOR_NUMBER = '258861438146';
export const BOOTSTRAP_ADMIN_EMAIL = 'pedronobrenobre480@gmail.com';
export const CAMPUS_AUTHORIZATION_EMAIL = 'campusnacalaaeur@gmail.com';

export const REPOSITORY_CATEGORIES: RepositoryCategory[] = [
  {
    code: '00',
    title: '00 INFORMAÇÕES INSTITUCIONAIS',
    shortTitle: 'Informações Institucionais',
    description: 'Apresentação, regulamento e contactos',
    driveFolderPattern: '00',
  },
  {
    code: '01',
    title: '01 CERTIFICADOS DE PARTICIPAÇÃO',
    shortTitle: 'Participação',
    description: 'Participação em eventos e actividades',
    driveFolderPattern: '01',
  },
  {
    code: '02',
    title: '02 CERTIFICADOS DE FORMAÇÃO',
    shortTitle: 'Formação',
    description: 'Cursos, capacitações e workshops',
    driveFolderPattern: '02',
  },
  {
    code: '03',
    title: '03 CERTIFICADOS DE PALESTRAS E SEMINÁRIOS',
    shortTitle: 'Palestras e Seminários',
    description: 'Eventos científicos e académicos',
    driveFolderPattern: '03',
  },
  {
    code: '04',
    title: '04 CERTIFICADOS DE VOLUNTARIADO',
    shortTitle: 'Voluntariado',
    description: 'Acções sociais e comunitárias',
    driveFolderPattern: '04',
  },
  {
    code: '05',
    title: '05 CERTIFICADOS DE MÉRITO E RECONHECIMENTO',
    shortTitle: 'Mérito e Reconhecimento',
    description: 'Distinções e reconhecimento de membros',
    driveFolderPattern: '05',
  },
  {
    code: '06',
    title: '06 REGISTO E VERIFICAÇÃO',
    shortTitle: 'Registo e Verificação',
    description: 'Índice de certificados e códigos de referência',
    driveFolderPattern: '06',
  },
  {
    code: '07',
    title: '07 ARQUIVO HISTÓRICO',
    shortTitle: 'Arquivo Histórico',
    description: 'Repositório digital de documentos de longo prazo',
    driveFolderPattern: '07',
  },
];

export const EMISSION_STATUS_OPTIONS: EmissionStatus[] = [
  'Pendente',
  'Em Processamento',
  'Emitido',
  'Disponível',
  'Entregue',
  'Revogado',
];

export interface UserProfileRecord {
  uid: string;
  displayName: string;
  email: string;
  course?: string;
  studentNumber?: string;
  avatarDataUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RegisteredAccountRecord {
  id: string;
  username: string;
  fullName: string;
  course?: string;
  studentNumber: string;
  email?: string;
  accountType: 'offline' | 'online' | 'offline+online';
  authProtected: boolean;
  authMethod: string;
  linkedOnlineEmail?: string;
  linkedGoogleUid?: string;
  onlineAuthStatus?:
    | 'offline_only'
    | 'pending_campus_email_auth'
    | 'authorized_by_campus_email'
    | 'rejected';
  onlineAuthorizedBy?: string;
  onlineAuthorizedAt?: string;
  emailDispatchStatus?: 'not_sent' | 'sent';
  lastEmailedAt?: string;
  avatarDataUrl?: string;
  sentToAdminsAt: string;
  driveExportStatus: 'not_sent' | 'pending_approval' | 'approved' | 'sent_to_drive' | 'rejected';
  driveFileId?: string;
  driveWebViewLink?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PortalMessageRecord {
  id: string;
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
  createdAt: string;
}

export interface CertificateIssuanceRequest {
  id: string;
  requestedById: AdminUniqueId;
  requestedByName: string;
  requestedByCargo: string;
  sourceMode: 'database' | 'excel';
  outputFormat: 'pdf' | 'docx';
  templateName?: string;
  status: 'pending_coordinator' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNotes?: string;
  certificates: CertificateRecord[];
  createdAt: string;
}

export interface DriveExportRequest {
  id: string;
  requestedById: AdminUniqueId;
  requestedByName: string;
  requestedByCargo: string;
  accountIds: string[];
  accountCount: number;
  notes?: string;
  status: 'pending_coordinator' | 'approved' | 'sent_to_drive' | 'rejected';
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNotes?: string;
  driveFileId?: string;
  driveWebViewLink?: string;
  createdAt: string;
}

export interface CertificateRecord {
  id: string;
  verificationCode: string;
  studentName: string;
  studentNameLower: string;
  studentNumber?: string;
  categoryCode: CategoryCode;
  categoryName: string;
  eventTitle: string;
  issueDate: string;
  status: EmissionStatus;
  fileType: 'pdf' | 'docx' | 'drive';
  driveFileId?: string;
  driveWebViewLink?: string;
  driveDownloadLink?: string;
  templateName?: string;
  workloadHours?: string;
  isPublic: boolean;
  createdBy: string;
  approvedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentRecord {
  id: string;
  studentNumber: string;
  fullName: string;
  phone?: string;
  email?: string;
  course?: string;
  categoryCode: CategoryCode;
  eventTitle: string;
  emissionStatus: EmissionStatus;
  verificationCode?: string;
  notes?: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RepositoryDocRecord {
  id: string;
  title: string;
  description?: string;
  categoryCode: CategoryCode;
  fileType: 'pdf' | 'docx' | 'gdoc' | 'folder' | 'other';
  fileName: string;
  driveFileId?: string;
  driveFolderId?: string;
  driveWebViewLink?: string;
  driveDownloadLink?: string;
  visibility: DocumentVisibility;
  allowDownload: boolean;
  uploadedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CertificateTemplateRecord {
  id: string;
  name: string;
  categoryCode: CategoryCode;
  format: 'pdf' | 'docx';
  driveFileId?: string;
  driveWebViewLink?: string;
  placeholders: string[];
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DocumentPermissionRecord {
  id: string;
  docId: string;
  docTitle: string;
  driveFileId?: string;
  visibility: DocumentVisibility;
  allowDownload: boolean;
  allowedEmails: string[];
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AccessLogRecord {
  id: string;
  action: LogActionType;
  actorUid: string;
  actorEmail?: string;
  actorName?: string;
  targetType:
    | 'certificate'
    | 'document'
    | 'student'
    | 'template'
    | 'permission'
    | 'session'
    | 'account'
    | 'authorization';
  targetId?: string;
  targetLabel: string;
  categoryCode?: string;
  details?: string;
  createdAt?: unknown;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  webContentLink?: string;
  parents?: string[];
  categoryCode?: CategoryCode;
}
