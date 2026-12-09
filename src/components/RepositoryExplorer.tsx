import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Folder,
  FolderOpen,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CategoryCode,
  CertificateRecord,
  DriveFileItem,
  REPOSITORY_CATEGORIES,
  RepositoryDocRecord,
  ROOT_DRIVE_FOLDER_URL,
} from '../types/repository';
import {
  downloadDriveFileBlob,
  DriveSubfolderMap,
  formatDriveFileTypeLabel,
} from '../lib/driveApi';
import {
  generateDocxCertificateBlob,
  generatePdfCertificateBlob,
  triggerBlobDownload,
} from '../lib/certificateGenerator';
import { logAccessEvent } from '../lib/repositoryService';

interface RepositoryExplorerProps {
  repositoryDocs: RepositoryDocRecord[];
  publicCertificates: CertificateRecord[];
  driveFiles: DriveFileItem[];
  driveSubfolders: DriveSubfolderMap;
  driveToken: string | null;
  driveLoading: boolean;
  onSyncDrive: () => void;
  onRequestDriveLogin: () => void;
}

export const RepositoryExplorer: React.FC<RepositoryExplorerProps> = ({
  repositoryDocs,
  publicCertificates,
  driveFiles,
  driveSubfolders,
  driveToken,
  driveLoading,
  onSyncDrive,
  onRequestDriveLogin,
}) => {
  // Null initially so folder details only appear when the user clicks an option
  const [selectedCategory, setSelectedCategory] = useState<CategoryCode | null>(
    null
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeCategoryObj = useMemo(
    () =>
      selectedCategory
        ? REPOSITORY_CATEGORIES.find((c) => c.code === selectedCategory) ?? null
        : null,
    [selectedCategory]
  );

  const docsInCategory = useMemo(
    () =>
      selectedCategory
        ? repositoryDocs.filter((d) => d.categoryCode === selectedCategory)
        : [],
    [repositoryDocs, selectedCategory]
  );

  const certsInCategory = useMemo(
    () =>
      selectedCategory
        ? publicCertificates.filter((c) => c.categoryCode === selectedCategory)
        : [],
    [publicCertificates, selectedCategory]
  );

  const driveFilesInCategory = useMemo(() => {
    if (!selectedCategory) return [];
    const subfolderId = driveSubfolders[selectedCategory]?.id;
    return driveFiles.filter(
      (f) =>
        f.categoryCode === selectedCategory ||
        (subfolderId && f.parents?.includes(subfolderId))
    );
  }, [driveFiles, driveSubfolders, selectedCategory]);

  const handleDownloadDrive = async (file: DriveFileItem, docId?: string) => {
    if (!driveToken) {
      onRequestDriveLogin();
      return;
    }
    setBusyId(file.id);
    setErrorMsg(null);
    try {
      await downloadDriveFileBlob(driveToken, file.id, file.mimeType, file.name);
      await logAccessEvent({
        action: 'download',
        targetType: 'document',
        targetId: docId || file.id,
        targetLabel: file.name,
        categoryCode: selectedCategory ?? undefined,
        details: 'Transferência de documento do repositório',
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao transferir arquivo.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadDocRecord = async (docItem: RepositoryDocRecord) => {
    if (!docItem.allowDownload) {
      setErrorMsg('O download deste documento foi restringido pelo administrador.');
      return;
    }
    if (docItem.driveFileId) {
      if (driveToken) {
        await handleDownloadDrive(
          {
            id: docItem.driveFileId,
            name: docItem.fileName,
            mimeType:
              docItem.fileType === 'pdf'
                ? 'application/pdf'
                : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          },
          docItem.id
        );
        return;
      }
      if (docItem.driveDownloadLink || docItem.driveWebViewLink) {
        window.open(
          docItem.driveDownloadLink || docItem.driveWebViewLink,
          '_blank',
          'noopener,noreferrer'
        );
        return;
      }
    }
    setErrorMsg('Conecte sua conta Google para transferir arquivos hospedados no Drive.');
  };

  return (
    <section className="py-10">
      <div className="max-w-[1200px] mx-auto px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#4A83BD] dark:text-[#7FB2E5] mb-1">
              Estrutura Oficial · Pastas 00 a 07
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-950 dark:text-slate-100">
              AEUR Campus Nacala – Repositório Digital
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Clique em uma das pastas abaixo para abrir os documentos, regulamentos e certificados dessa categoria.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {driveToken ? (
              <button
                type="button"
                onClick={onSyncDrive}
                disabled={driveLoading}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${driveLoading ? 'animate-spin' : ''}`} />
                {driveLoading ? 'A sincronizar Drive...' : 'Sincronizar Google Drive'}
              </button>
            ) : (
              <button
                type="button"
                onClick={onRequestDriveLogin}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0B245B] dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                Conectar Google Drive
              </button>
            )}
            <a
              href={ROOT_DRIVE_FOLDER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] transition-colors whitespace-nowrap"
            >
              Repositório Drive
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Clean 8-Option Repository Menu */}
          <div className="lg:col-span-5 space-y-2">
            {REPOSITORY_CATEGORIES.map((cat) => {
              const isSelected = cat.code === selectedCategory;
              const count =
                repositoryDocs.filter((d) => d.categoryCode === cat.code).length +
                publicCertificates.filter((c) => c.categoryCode === cat.code).length +
                driveFiles.filter((f) => f.categoryCode === cat.code).length;

              return (
                <motion.button
                  key={cat.code}
                  type="button"
                  whileHover={{ x: 3 }}
                  whileTap={{ scale: 0.99 }}
                  onClick={() => {
                    setSelectedCategory((prev) =>
                      prev === cat.code ? null : cat.code
                    );
                    setErrorMsg(null);
                  }}
                  className={`w-full text-left px-4 py-3.5 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                    isSelected
                      ? 'bg-[#0B245B] text-white border-[#0B245B] dark:bg-[#133275] dark:border-[#FACC15]/60'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-[#4A83BD] text-slate-900 dark:text-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {isSelected ? (
                      <FolderOpen className="w-4 h-4 text-[#FACC15] shrink-0" />
                    ) : (
                      <Folder className="w-4 h-4 text-[#4A83BD] shrink-0" />
                    )}
                    <span className="text-xs font-bold tracking-wide truncate">
                      {cat.title}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`font-mono-tabular text-xs ${
                        isSelected
                          ? 'text-[#FACC15]'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {count}
                    </span>
                    <ChevronRight
                      className={`w-4 h-4 transition-transform ${
                        isSelected
                          ? 'rotate-90 text-white'
                          : 'text-slate-400'
                      }`}
                    />
                  </div>
                </motion.button>
              );
            })}
          </div>

          {/* Right: Information appears ONLY when a folder option is clicked */}
          <div className="lg:col-span-7">
            <AnimatePresence mode="wait">
              {!activeCategoryObj ? (
                <motion.div
                  key="repo-empty"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center"
                >
                  <FolderOpen className="w-10 h-10 text-[#4A83BD] mx-auto mb-3" />
                  <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                    Selecione uma pasta do repositório
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5 max-w-md mx-auto">
                    As informações, regulamentos e documentos de cada categoria serão exibidos aqui apenas quando clicar na opção desejada à esquerda.
                  </p>
                </motion.div>
              ) : (
                <motion.div
                  key={activeCategoryObj.code}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      <p className="font-mono-tabular text-xs font-semibold text-[#CA8A04] dark:text-[#FACC15]">
                        Pasta {activeCategoryObj.code}
                      </p>
                      <h2 className="font-display text-xl font-semibold text-[#0B245B] dark:text-slate-100 mt-0.5">
                        {activeCategoryObj.shortTitle}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {activeCategoryObj.description}
                      </p>
                    </div>
                    {driveSubfolders[activeCategoryObj.code]?.webViewLink && (
                      <a
                        href={driveSubfolders[activeCategoryObj.code].webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B245B] dark:text-[#7FB2E5] hover:underline shrink-0"
                      >
                        Abrir pasta no Drive
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>

                  {errorMsg && (
                    <div className="mt-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
                      {errorMsg}
                    </div>
                  )}

                  <div className="mt-5 space-y-3">
                    {docsInCategory.map((docItem) => (
                      <div
                        key={docItem.id}
                        className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F6F8FB] dark:bg-slate-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-1">
                            <span className="uppercase font-semibold text-[#0B245B] dark:text-[#FACC15]">
                              {docItem.fileType}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {docItem.visibility === 'public'
                                ? 'Acesso Público'
                                : docItem.visibility === 'authenticated'
                                  ? 'Utilizadores Autenticados'
                                  : 'Restrito Admin'}
                            </span>
                          </div>
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {docItem.title}
                          </h3>
                          {docItem.description && (
                            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-2">
                              {docItem.description}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {docItem.allowDownload ? (
                            <button
                              type="button"
                              onClick={() => handleDownloadDocRecord(docItem)}
                              disabled={busyId === docItem.driveFileId}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] transition-colors cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Baixar
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                              <Lock className="w-3.5 h-3.5" />
                              Somente leitura
                            </span>
                          )}
                        </div>
                      </div>
                    ))}

                    {driveFilesInCategory.map((file) => (
                      <div
                        key={`df-${file.id}`}
                        className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-1">
                            <span className="font-semibold text-[#4A83BD] dark:text-[#7FB2E5]">
                              Google Drive
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {formatDriveFileTypeLabel(file.mimeType, file.name)}
                            </span>
                          </div>
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">
                            {file.name}
                          </h3>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleDownloadDrive(file)}
                            disabled={busyId === file.id}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] transition-colors cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {busyId === file.id ? 'A transferir...' : 'Transferir'}
                          </button>
                          {file.webViewLink && (
                            <a
                              href={file.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#4A83BD] dark:text-[#7FB2E5] hover:text-[#0B245B] dark:hover:text-white"
                            >
                              Drive
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    ))}

                    {certsInCategory.map((cert) => (
                      <div
                        key={`cat-cert-${cert.id}`}
                        className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-1">
                            <span className="font-mono-tabular font-semibold text-[#0B245B] dark:text-[#FACC15]">
                              {cert.verificationCode}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{cert.status}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular">{cert.issueDate}</span>
                          </div>
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {cert.studentName} — {cert.eventTitle}
                          </h3>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              const blob = await generatePdfCertificateBlob(cert);
                              triggerBlobDownload(blob, `${cert.verificationCode}.pdf`);
                              await logAccessEvent({
                                action: 'download',
                                targetType: 'certificate',
                                targetId: cert.id,
                                targetLabel: cert.verificationCode,
                                categoryCode: cert.categoryCode,
                                details: 'Download via pasta do repositório (PDF)',
                              });
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            PDF
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const blob = await generateDocxCertificateBlob(cert);
                              triggerBlobDownload(
                                blob,
                                `${cert.verificationCode}.docx`
                              );
                              await logAccessEvent({
                                action: 'download',
                                targetType: 'certificate',
                                targetId: cert.id,
                                targetLabel: cert.verificationCode,
                                categoryCode: cert.categoryCode,
                                details: 'Download via pasta do repositório (Word)',
                              });
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            Word
                          </button>
                        </div>
                      </div>
                    ))}

                    {docsInCategory.length === 0 &&
                      driveFilesInCategory.length === 0 &&
                      certsInCategory.length === 0 && (
                        <div className="py-10 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                          <FileText className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                            Nenhum documento listado na pasta {activeCategoryObj.code}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
                            {driveToken
                              ? 'Esta pasta ainda não possui documentos indexados.'
                              : 'Conecte sua conta Google ou abra a pasta oficial do Drive para visualizar os arquivos.'}
                          </p>
                        </div>
                      )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
};
