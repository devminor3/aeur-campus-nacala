import React, { useState } from 'react';
import {
  Activity,
  Crown,
  FilePlus2,
  FolderCog,
  LogOut,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import {
  AccessLogRecord,
  AdminSessionInfo,
  CertificateIssuanceRequest,
  CertificateRecord,
  CertificateTemplateRecord,
  DocumentPermissionRecord,
  DriveExportRequest,
  RegisteredAccountRecord,
  RepositoryDocRecord,
  StudentRecord,
} from '../types/repository';
import { AdminLoginGate } from './AdminLoginGate';
import { AdminDocumentsTab } from './admin/AdminDocumentsTab';
import { AdminBatchIssuanceTab } from './admin/AdminBatchIssuanceTab';
import { AdminStudentsTab } from './admin/AdminStudentsTab';
import { AdminPermissionsTab } from './admin/AdminPermissionsTab';
import { AdminLogsTab } from './admin/AdminLogsTab';
import { AdminAccountsAndAuthTab } from './admin/AdminAccountsAndAuthTab';

interface AdminConsoleProps {
  user: User | null;
  isFirebaseAdmin: boolean;
  adminToken: string | null;
  adminSession: AdminSessionInfo | null;
  driveToken: string | null;
  certificates: CertificateRecord[];
  students: StudentRecord[];
  repositoryDocs: RepositoryDocRecord[];
  templates: CertificateTemplateRecord[];
  permissions: DocumentPermissionRecord[];
  accessLogs: AccessLogRecord[];
  registeredAccounts: RegisteredAccountRecord[];
  certificateRequests: CertificateIssuanceRequest[];
  driveExportRequests: DriveExportRequest[];
  onAdminLoginSuccess: (token: string, admin: AdminSessionInfo) => void;
  onAdminLogout: () => void;
  onRefreshServerData: () => void;
  onSignInGoogle: () => void;
  onAuthorizeWorkspace?: () => Promise<string | null>;
  onDriveSync: () => void;
}

type AdminTab =
  | 'issuance'
  | 'authorizations'
  | 'students'
  | 'documents'
  | 'permissions'
  | 'logs';

export const AdminConsole: React.FC<AdminConsoleProps> = ({
  isFirebaseAdmin,
  adminToken,
  adminSession,
  driveToken,
  certificates,
  students,
  repositoryDocs,
  templates,
  permissions,
  accessLogs,
  registeredAccounts,
  certificateRequests,
  driveExportRequests,
  onAdminLoginSuccess,
  onAdminLogout,
  onRefreshServerData,
  onSignInGoogle,
  onAuthorizeWorkspace,
  onDriveSync,
}) => {
  // Click-to-reveal: admin menu starts collapsed until user clicks an option
  const [activeTab, setActiveTab] = useState<AdminTab | null>(null);

  if (!adminToken || !adminSession) {
    return <AdminLoginGate onAuthenticated={onAdminLoginSuccess} />;
  }

  const isSupreme = adminSession.authority === 'supreme';
  const pendingCount =
    certificateRequests.filter((r) => r.status === 'pending_coordinator').length +
    driveExportRequests.filter((r) => r.status === 'pending_coordinator').length;

  const tabs: {
    id: AdminTab;
    label: string;
    desc: string;
    Icon: typeof FilePlus2;
  }[] = [
    {
      id: 'issuance',
      label: isSupreme ? 'Emissão Automática' : 'Preparar Emissão',
      desc: isSupreme
        ? 'Emitir direto via BD ou Excel'
        : 'Submeter ao Coordenador',
      Icon: FilePlus2,
    },
    {
      id: 'authorizations',
      label:
        pendingCount > 0
          ? `Contas e Drive (${pendingCount})`
          : 'Contas e Drive',
      desc: isSupreme
        ? `Aprovar pedidos · ${registeredAccounts.length} contas`
        : `Pedir envio · ${registeredAccounts.length} contas`,
      Icon: UserCheck,
    },
    {
      id: 'students',
      label: 'Estudantes e Status',
      desc: 'Cadastrar números e status',
      Icon: Users,
    },
    {
      id: 'documents',
      label: 'Documentos e Modelos',
      desc: 'Carregar Word, PDF e modelos',
      Icon: FolderCog,
    },
    {
      id: 'permissions',
      label: 'Permissões',
      desc: 'Visibilidade e downloads',
      Icon: ShieldCheck,
    },
    {
      id: 'logs',
      label: 'Logs de Acesso',
      desc: 'Auditoria em tempo real',
      Icon: Activity,
    },
  ];

  return (
    <section className="py-10">
      <div className="max-w-[1200px] mx-auto px-6 space-y-6">
        {/* Top Bar */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#CA8A04] dark:text-[#FACC15] mb-1 inline-flex items-center gap-1.5">
              {isSupreme && <Crown className="w-3.5 h-3.5" />}
              {adminSession.cargo}
              {isSupreme
                ? ' · Autoridade Máxima'
                : ' · Sujeito a Autorização do Coordenador'}
            </p>
            <h1 className="font-display text-3xl font-semibold text-[#0B245B] dark:text-slate-100">
              {adminSession.fullName}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {!driveToken && (
              <button
                type="button"
                onClick={onSignInGoogle}
                className="px-3.5 py-2 text-xs font-semibold text-[#0B245B] dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Ligar Google Drive
              </button>
            )}
            <button
              type="button"
              onClick={onAdminLogout}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 dark:text-red-300 bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/60 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair do Modo Admin
            </button>
          </div>
        </div>

        {/* Clean 6-Option Menu Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
          {tabs.map((tab) => {
            const Icon = tab.Icon;
            const active = activeTab === tab.id;
            return (
              <motion.button
                key={tab.id}
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.98 }}
                onClick={() =>
                  setActiveTab((prev) => (prev === tab.id ? null : tab.id))
                }
                className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0B245B] text-white border-[#0B245B] dark:bg-[#133275] dark:border-[#FACC15]/60'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-[#4A83BD] text-slate-900 dark:text-slate-100'
                }`}
              >
                <Icon
                  className={`w-5 h-5 mb-2 ${
                    active ? 'text-[#FACC15]' : 'text-[#0B245B] dark:text-[#7FB2E5]'
                  }`}
                />
                <p className="text-xs font-bold">{tab.label}</p>
                <p
                  className={`text-[11px] mt-0.5 ${
                    active
                      ? 'text-slate-200'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {tab.desc}
                </p>
              </motion.button>
            );
          })}
        </div>

        {/* Content appears ONLY when a menu option is clicked */}
        <AnimatePresence mode="wait">
          {!activeTab ? (
            <motion.div
              key="admin-empty"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center"
            >
              <ShieldCheck className="w-9 h-9 text-[#4A83BD] mx-auto mb-2.5" />
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Selecione uma opção administrativa acima
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                As ferramentas de emissão, contas online/offline, autorizações do Coordenador, estudantes, documentos, permissões ou logs serão abertas ao clicar no menu correspondente.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 max-w-2xl mx-auto mt-6 text-left">
                <div className="p-3 rounded-lg bg-[#F6F8FB] dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Certificados
                  </p>
                  <p className="font-mono-tabular text-base font-semibold text-[#0B245B] dark:text-[#FACC15]">
                    {certificates.length}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-[#F6F8FB] dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Contas Env.
                  </p>
                  <p className="font-mono-tabular text-base font-semibold text-[#0B245B] dark:text-[#FACC15]">
                    {registeredAccounts.length}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-[#F6F8FB] dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Pendentes
                  </p>
                  <p className="font-mono-tabular text-base font-semibold text-[#CA8A04] dark:text-[#FACC15]">
                    {pendingCount}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-[#F6F8FB] dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Estudantes
                  </p>
                  <p className="font-mono-tabular text-base font-semibold text-[#0B245B] dark:text-[#FACC15]">
                    {students.length}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-[#F6F8FB] dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Logs
                  </p>
                  <p className="font-mono-tabular text-base font-semibold text-[#0B245B] dark:text-[#FACC15]">
                    {accessLogs.length}
                  </p>
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeTab === 'issuance' && (
                <AdminBatchIssuanceTab
                  adminToken={adminToken}
                  adminSession={adminSession}
                  isFirebaseAdmin={isFirebaseAdmin}
                  driveToken={driveToken}
                  students={students}
                  templates={templates}
                  onDriveSync={onDriveSync}
                  onRefreshServerData={onRefreshServerData}
                />
              )}

              {activeTab === 'authorizations' && (
                <AdminAccountsAndAuthTab
                  adminToken={adminToken}
                  adminSession={adminSession}
                  isFirebaseAdmin={isFirebaseAdmin}
                  driveToken={driveToken}
                  registeredAccounts={registeredAccounts}
                  certificateRequests={certificateRequests}
                  driveExportRequests={driveExportRequests}
                  onSignInGoogle={onSignInGoogle}
                  onAuthorizeWorkspace={onAuthorizeWorkspace}
                  onDriveSync={onDriveSync}
                  onRefreshServerData={onRefreshServerData}
                />
              )}

              {activeTab === 'students' && (
                <AdminStudentsTab
                  adminToken={adminToken}
                  isFirebaseAdmin={isFirebaseAdmin}
                  students={students}
                  onRefreshServerData={onRefreshServerData}
                />
              )}

              {activeTab === 'documents' && (
                <AdminDocumentsTab
                  adminToken={adminToken}
                  isFirebaseAdmin={isFirebaseAdmin}
                  driveToken={driveToken}
                  repositoryDocs={repositoryDocs}
                  templates={templates}
                  onRequestDriveLogin={onSignInGoogle}
                  onDriveSync={onDriveSync}
                  onRefreshServerData={onRefreshServerData}
                />
              )}

              {activeTab === 'permissions' && (
                <AdminPermissionsTab
                  adminToken={adminToken}
                  isFirebaseAdmin={isFirebaseAdmin}
                  driveToken={driveToken}
                  repositoryDocs={repositoryDocs}
                  permissions={permissions}
                  onRefreshServerData={onRefreshServerData}
                />
              )}

              {activeTab === 'logs' && <AdminLogsTab logs={accessLogs} />}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
};
