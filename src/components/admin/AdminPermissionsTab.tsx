import React, { useState } from 'react';
import { Lock, Shield } from 'lucide-react';
import {
  DocumentPermissionRecord,
  DocumentVisibility,
  RepositoryDocRecord,
} from '../../types/repository';
import { updateDriveFileSharing } from '../../lib/driveApi';
import { saveServerPermission } from '../../lib/adminApi';
import { updateDocumentPermissionPolicy } from '../../lib/repositoryService';

interface AdminPermissionsTabProps {
  adminToken: string;
  isFirebaseAdmin: boolean;
  driveToken: string | null;
  repositoryDocs: RepositoryDocRecord[];
  permissions: DocumentPermissionRecord[];
  onRefreshServerData: () => void;
}

export const AdminPermissionsTab: React.FC<AdminPermissionsTabProps> = ({
  adminToken,
  isFirebaseAdmin,
  driveToken,
  repositoryDocs,
  permissions,
  onRefreshServerData,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [emailsDraft, setEmailsDraft] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const items = repositoryDocs.map((docItem) => {
    const existingPerm = permissions.find((p) => p.docId === docItem.id);
    return {
      docId: docItem.id,
      docTitle: docItem.title,
      driveFileId: docItem.driveFileId,
      visibility: existingPerm?.visibility ?? docItem.visibility,
      allowDownload: existingPerm?.allowDownload ?? docItem.allowDownload,
      allowedEmails: existingPerm?.allowedEmails ?? [],
    };
  });

  const handleSavePolicy = async (
    item: (typeof items)[number],
    nextVisibility: DocumentVisibility,
    nextAllowDownload: boolean
  ) => {
    setBusyId(item.docId);
    setFeedback(null);
    try {
      const emailInput = emailsDraft[item.docId];
      const allowedEmails =
        emailInput !== undefined
          ? emailInput
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : item.allowedEmails;

      await saveServerPermission(adminToken, {
        docId: item.docId,
        docTitle: item.docTitle,
        driveFileId: item.driveFileId,
        visibility: nextVisibility,
        allowDownload: nextAllowDownload,
        allowedEmails,
      });

      if (isFirebaseAdmin) {
        await updateDocumentPermissionPolicy({
          docId: item.docId,
          docTitle: item.docTitle,
          driveFileId: item.driveFileId,
          visibility: nextVisibility,
          allowDownload: nextAllowDownload,
          allowedEmails,
        }).catch(() => undefined);
      }

      if (item.driveFileId && driveToken) {
        await updateDriveFileSharing(
          driveToken,
          item.driveFileId,
          nextVisibility,
          allowedEmails
        ).catch(() => undefined);
      }

      onRefreshServerData();
      setFeedback({
        type: 'ok',
        text: `Permissões atualizadas para "${item.docTitle}".`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Erro ao atualizar permissões do documento.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
      <div>
        <h2 className="font-display text-lg font-semibold text-[#0B245B] dark:text-slate-100 flex items-center gap-2">
          <Shield className="w-5 h-5" />
          Gestão de Permissões e Segurança dos Documentos
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Controle o nível de visibilidade, permissão de download e e-mails autorizados no repositório e no Google Drive.
        </p>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg border text-xs ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {items.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
          <Lock className="w-6 h-6 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
          Nenhum documento registado ainda para configurar permissões.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {items.map((item) => {
            const draftValue =
              emailsDraft[item.docId] ?? item.allowedEmails.join(', ');
            return (
              <div
                key={item.docId}
                className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {item.docTitle}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular mt-0.5">
                    ID: {item.docId}
                    {item.driveFileId ? ` · Drive: ${item.driveFileId}` : ''}
                  </p>
                  <input
                    type="text"
                    value={draftValue}
                    onChange={(e) =>
                      setEmailsDraft((prev) => ({
                        ...prev,
                        [item.docId]: e.target.value,
                      }))
                    }
                    placeholder="E-mails autorizados no Drive (separados por vírgula)"
                    className="mt-2 w-full max-w-md px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <select
                    value={item.visibility}
                    disabled={busyId === item.docId}
                    onChange={(e) =>
                      handleSavePolicy(
                        item,
                        e.target.value as DocumentVisibility,
                        item.allowDownload
                      )
                    }
                    className="px-3 py-1.5 text-xs font-semibold border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="public">Público</option>
                    <option value="authenticated">Autenticados</option>
                    <option value="admin">Somente Admins</option>
                  </select>

                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={item.allowDownload}
                      disabled={busyId === item.docId}
                      onChange={(e) =>
                        handleSavePolicy(
                          item,
                          item.visibility,
                          e.target.checked
                        )
                      }
                      className="rounded border-slate-300 dark:border-slate-600"
                    />
                    Permitir download
                  </label>

                  <button
                    type="button"
                    disabled={busyId === item.docId}
                    onClick={() =>
                      handleSavePolicy(item, item.visibility, item.allowDownload)
                    }
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] cursor-pointer disabled:opacity-60"
                  >
                    Aplicar
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
