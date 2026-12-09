import React, { useState } from 'react';
import { ExternalLink, FileText, Trash2, Upload } from 'lucide-react';
import {
  CategoryCode,
  CertificateTemplateRecord,
  DocumentVisibility,
  REPOSITORY_CATEGORIES,
  RepositoryDocRecord,
} from '../../types/repository';
import { deleteDriveFile, uploadFileToDrive } from '../../lib/driveApi';
import {
  deleteServerDocument,
  saveServerDocument,
  sendServerAuditLog,
} from '../../lib/adminApi';
import {
  createCertificateTemplateRecord,
  createRepositoryDoc,
  deleteRepositoryDoc,
  deleteTemplateRecord,
  logAccessEvent,
} from '../../lib/repositoryService';
import { ConfirmModal } from '../ConfirmModal';

interface AdminDocumentsTabProps {
  adminToken: string;
  isFirebaseAdmin: boolean;
  driveToken: string | null;
  repositoryDocs: RepositoryDocRecord[];
  templates: CertificateTemplateRecord[];
  onRequestDriveLogin: () => void;
  onDriveSync: () => void;
  onRefreshServerData: () => void;
}

export const AdminDocumentsTab: React.FC<AdminDocumentsTabProps> = ({
  adminToken,
  isFirebaseAdmin,
  driveToken,
  repositoryDocs,
  templates,
  onRequestDriveLogin,
  onDriveSync,
  onRefreshServerData,
}) => {
  const [docTitle, setDocTitle] = useState('');
  const [docDesc, setDocDesc] = useState('');
  const [docCategory, setDocCategory] = useState<CategoryCode>('00');
  const [docVisibility, setDocVisibility] = useState<DocumentVisibility>('public');
  const [docAllowDownload, setDocAllowDownload] = useState(true);
  const [docFile, setDocFile] = useState<File | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  const [tplName, setTplName] = useState('');
  const [tplCategory, setTplCategory] = useState<CategoryCode>('01');
  const [tplFile, setTplFile] = useState<File | null>(null);
  const [uploadingTpl, setUploadingTpl] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [pendingDelete, setPendingDelete] = useState<{
    kind: 'doc' | 'tpl';
    id: string;
    label: string;
    driveFileId?: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const detectDocFileType = (
    name: string
  ): 'pdf' | 'docx' | 'gdoc' | 'folder' | 'other' => {
    const lower = name.toLowerCase();
    if (lower.endsWith('.pdf')) return 'pdf';
    if (lower.endsWith('.docx') || lower.endsWith('.doc')) return 'docx';
    return 'other';
  };

  const handleUploadDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docFile) {
      setFeedback({ type: 'err', text: 'Selecione um arquivo Word ou PDF.' });
      return;
    }
    setUploadingDoc(true);
    setFeedback(null);
    try {
      let driveFileId: string | undefined;
      let driveWebViewLink: string | undefined;
      let driveDownloadLink: string | undefined;

      if (driveToken) {
        const uploaded = await uploadFileToDrive(
          driveToken,
          docFile,
          docFile.name,
          docFile.type || 'application/octet-stream',
          docCategory
        );
        driveFileId = uploaded.id;
        driveWebViewLink = uploaded.webViewLink;
        driveDownloadLink = uploaded.webContentLink;
        onDriveSync();
      }

      const fileType = detectDocFileType(docFile.name);
      const saved = await saveServerDocument(adminToken, {
        title: docTitle || docFile.name,
        description: docDesc || undefined,
        categoryCode: docCategory,
        fileType,
        fileName: docFile.name,
        driveFileId,
        driveWebViewLink,
        driveDownloadLink,
        visibility: docVisibility,
        allowDownload: docAllowDownload,
      });

      if (isFirebaseAdmin) {
        await createRepositoryDoc({
          title: docTitle || docFile.name,
          description: docDesc || undefined,
          categoryCode: docCategory,
          fileType,
          fileName: docFile.name,
          driveFileId,
          driveWebViewLink,
          driveDownloadLink,
          visibility: docVisibility,
          allowDownload: docAllowDownload,
        }).catch(() => undefined);

        await logAccessEvent({
          action: 'upload',
          targetType: 'document',
          targetId: saved.id,
          targetLabel: docTitle || docFile.name,
          categoryCode: docCategory,
          details: driveFileId
            ? 'Documento enviado ao Google Drive e indexado'
            : 'Documento indexado no repositório',
        }).catch(() => undefined);
      }

      await sendServerAuditLog(adminToken, {
        action: 'upload',
        targetType: 'document',
        targetId: saved.id,
        targetLabel: docTitle || docFile.name,
        categoryCode: docCategory,
        details: driveFileId
          ? 'Documento enviado ao Google Drive e indexado'
          : 'Documento indexado no repositório',
      });

      onRefreshServerData();
      setDocTitle('');
      setDocDesc('');
      setDocFile(null);
      setFeedback({
        type: 'ok',
        text: driveFileId
          ? 'Documento carregado para o Google Drive e registado no repositório.'
          : 'Documento registado no repositório.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao carregar documento.',
      });
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleUploadTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplFile) {
      setFeedback({ type: 'err', text: 'Selecione um modelo em Word (.docx) ou PDF.' });
      return;
    }
    const lower = tplFile.name.toLowerCase();
    const format: 'pdf' | 'docx' = lower.endsWith('.pdf') ? 'pdf' : 'docx';
    setUploadingTpl(true);
    setFeedback(null);
    try {
      let driveFileId: string | undefined;
      let driveWebViewLink: string | undefined;
      if (driveToken) {
        const uploaded = await uploadFileToDrive(
          driveToken,
          tplFile,
          `MODELO_${tplFile.name}`,
          tplFile.type || 'application/octet-stream',
          '06'
        );
        driveFileId = uploaded.id;
        driveWebViewLink = uploaded.webViewLink;
        onDriveSync();
      }

      if (isFirebaseAdmin) {
        await createCertificateTemplateRecord({
          name: tplName || tplFile.name,
          categoryCode: tplCategory,
          format,
          driveFileId,
          driveWebViewLink,
          placeholders: [
            '{{NOME}}',
            '{{CODIGO}}',
            '{{EVENTO}}',
            '{{CATEGORIA}}',
            '{{DATA}}',
            '{{NUMERO_ESTUDANTE}}',
            '{{CARGA_HORARIA}}',
          ],
        }).catch(() => undefined);
      }

      await sendServerAuditLog(adminToken, {
        action: 'upload',
        targetType: 'template',
        targetLabel: tplName || tplFile.name,
        categoryCode: tplCategory,
        details: `Modelo de certificado (${format.toUpperCase()}) registado`,
      });

      onRefreshServerData();
      setTplName('');
      setTplFile(null);
      setFeedback({
        type: 'ok',
        text: 'Modelo de certificado registado com sucesso.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao guardar modelo.',
      });
    } finally {
      setUploadingTpl(false);
    }
  };

  const executeConfirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      if (pendingDelete.driveFileId && driveToken) {
        await deleteDriveFile(driveToken, pendingDelete.driveFileId).catch(
          () => undefined
        );
        onDriveSync();
      }
      if (pendingDelete.kind === 'doc') {
        await deleteServerDocument(adminToken, pendingDelete.id);
        if (isFirebaseAdmin) {
          await deleteRepositoryDoc(pendingDelete.id).catch(() => undefined);
        }
      } else if (isFirebaseAdmin) {
        await deleteTemplateRecord(pendingDelete.id).catch(() => undefined);
      }
      onRefreshServerData();
      setFeedback({
        type: 'ok',
        text: `"${pendingDelete.label}" removido com sucesso.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao eliminar.',
      });
    } finally {
      setDeleting(false);
      setPendingDelete(null);
    }
  };

  return (
    <div className="space-y-6">
      {!driveToken && (
        <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-amber-900 dark:text-amber-200">
            Para enviar arquivos Word/PDF e modelos diretamente para o Google Drive oficial, conecte a sua sessão Google.
          </p>
          <button
            type="button"
            onClick={onRequestDriveLogin}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] shrink-0 cursor-pointer"
          >
            Autorizar Google Drive
          </button>
        </div>
      )}

      {feedback && (
        <div
          className={`p-3.5 rounded-lg border text-xs ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleUploadDocument}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
        >
          <div>
            <h2 className="font-display text-lg font-semibold text-[#0B245B] dark:text-slate-100">
              Carregar Documento (Word ou PDF)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Envia para a pasta selecionada no Google Drive e indexa no repositório.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Título do Documento
            </label>
            <input
              type="text"
              required
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder="Ex: Regulamento Geral da AEUR Campus Nacala"
              className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Pasta do Repositório
              </label>
              <select
                value={docCategory}
                onChange={(e) => setDocCategory(e.target.value as CategoryCode)}
                className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                {REPOSITORY_CATEGORIES.map((cat) => (
                  <option key={cat.code} value={cat.code}>
                    {cat.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Visibilidade Inicial
              </label>
              <select
                value={docVisibility}
                onChange={(e) =>
                  setDocVisibility(e.target.value as DocumentVisibility)
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="public">Público (Todos)</option>
                <option value="authenticated">Estudantes Autenticados</option>
                <option value="admin">Somente Administradores</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Descrição curta (opcional)
            </label>
            <input
              type="text"
              value={docDesc}
              onChange={(e) => setDocDesc(e.target.value)}
              placeholder="Resumo do conteúdo do documento"
              className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={docAllowDownload}
              onChange={(e) => setDocAllowDownload(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600"
            />
            Permitir download pelos utilizadores
          </label>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Arquivo (.pdf, .docx, .doc)
            </label>
            <input
              type="file"
              accept=".pdf,.doc,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
              className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-2 file:px-3.5 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-100 dark:file:bg-slate-800 file:text-slate-800 dark:file:text-slate-100 hover:file:bg-slate-200"
            />
          </div>

          <button
            type="submit"
            disabled={uploadingDoc}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] transition-colors cursor-pointer disabled:opacity-60"
          >
            <Upload className="w-4 h-4" />
            {uploadingDoc ? 'A enviar documento...' : 'Publicar Documento'}
          </button>
        </form>

        <form
          onSubmit={handleUploadTemplate}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
        >
          <div>
            <h2 className="font-display text-lg font-semibold text-[#0B245B] dark:text-slate-100">
              Modelo de Certificado (Word ou PDF)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Carregue um modelo em Word (.docx) com marcadores{' '}
              <span className="font-mono-tabular text-slate-700 dark:text-slate-200">{'{{NOME}}'}</span>,{' '}
              <span className="font-mono-tabular text-slate-700 dark:text-slate-200">{'{{CODIGO}}'}</span> ou PDF timbrado.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Nome do Modelo
            </label>
            <input
              type="text"
              required
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
              placeholder="Ex: Modelo Oficial Formação 2026"
              className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Categoria Associada
            </label>
            <select
              value={tplCategory}
              onChange={(e) => setTplCategory(e.target.value as CategoryCode)}
              className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            >
              {REPOSITORY_CATEGORIES.map((cat) => (
                <option key={cat.code} value={cat.code}>
                  {cat.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Arquivo Modelo (.docx ou .pdf)
            </label>
            <input
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(e) => setTplFile(e.target.files?.[0] ?? null)}
              className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-2 file:px-3.5 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-100 dark:file:bg-slate-800 file:text-slate-800 dark:file:text-slate-100 hover:file:bg-slate-200"
            />
          </div>

          <button
            type="submit"
            disabled={uploadingTpl}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#CA8A04] rounded-lg hover:bg-[#A16207] transition-colors cursor-pointer disabled:opacity-60"
          >
            <FileText className="w-4 h-4" />
            {uploadingTpl ? 'A registar modelo...' : 'Guardar Modelo de Certificado'}
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Documentos Indexados ({repositoryDocs.length})
          </h4>
          {repositoryDocs.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Nenhum documento indexado ainda.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {repositoryDocs.map((docItem) => (
                <div
                  key={docItem.id}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {docItem.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Pasta {docItem.categoryCode} · {docItem.fileType.toUpperCase()} ·{' '}
                      {docItem.visibility}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {docItem.driveWebViewLink && (
                      <a
                        href={docItem.driveWebViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-[#0B245B] dark:hover:text-[#FACC15]"
                        aria-label="Abrir no Google Drive"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setPendingDelete({
                          kind: 'doc',
                          id: docItem.id,
                          label: docItem.title,
                          driveFileId: docItem.driveFileId,
                        })
                      }
                      className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                      aria-label={`Eliminar ${docItem.title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Modelos Registados ({templates.length})
          </h4>
          {templates.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              O modelo institucional oficial com o emblema da AEUR está ativo por padrão.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {templates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {tpl.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Pasta {tpl.categoryCode} · {tpl.format.toUpperCase()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setPendingDelete({
                        kind: 'tpl',
                        id: tpl.id,
                        label: tpl.name,
                        driveFileId: tpl.driveFileId,
                      })
                    }
                    className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                    aria-label={`Eliminar modelo ${tpl.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        isOpen={pendingDelete !== null}
        title="Confirmar eliminação"
        description={`Tem a certeza que deseja eliminar "${pendingDelete?.label ?? ''}"?`}
        confirmLabel="Eliminar"
        busy={deleting}
        onConfirm={executeConfirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
};
