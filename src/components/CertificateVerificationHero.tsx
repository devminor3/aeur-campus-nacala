import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CertificateRecord,
  DriveFileItem,
  EmissionStatus,
  ROOT_DRIVE_FOLDER_URL,
} from '../types/repository';
import {
  generateDocxCertificateBlob,
  generatePdfCertificateBlob,
  triggerBlobDownload,
} from '../lib/certificateGenerator';
import { downloadDriveFileBlob, formatDriveFileTypeLabel } from '../lib/driveApi';
import { searchServerCertificates, sendServerAuditLog } from '../lib/adminApi';
import { logAccessEvent, searchCertificatesInFirestore } from '../lib/repositoryService';

interface CertificateVerificationHeroProps {
  publicCertificates: CertificateRecord[];
  driveFiles: DriveFileItem[];
  driveToken: string | null;
  onRequestDriveLogin: () => void;
  onGoToRepository: () => void;
}

function getStatusMeta(status: EmissionStatus) {
  switch (status) {
    case 'Emitido':
    case 'Disponível':
    case 'Entregue':
      return {
        label: status,
        colorClass: 'text-emerald-800 dark:text-emerald-400',
        Icon: CheckCircle2,
      };
    case 'Revogado':
      return {
        label: 'Revogado',
        colorClass: 'text-red-700 dark:text-red-400',
        Icon: XCircle,
      };
    default:
      return {
        label: status,
        colorClass: 'text-amber-800 dark:text-amber-400',
        Icon: Clock,
      };
  }
}

export const CertificateVerificationHero: React.FC<CertificateVerificationHeroProps> = ({
  publicCertificates,
  driveFiles,
  driveToken,
  onRequestDriveLogin,
  onGoToRepository,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [showRecentList, setShowRecentList] = useState(false);
  const [matchedCerts, setMatchedCerts] = useState<CertificateRecord[]>([]);
  const [matchedDriveFiles, setMatchedDriveFiles] = useState<DriveFileItem[]>([]);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      setHasSearched(false);
      setMatchedCerts([]);
      setMatchedDriveFiles([]);
      return;
    }

    setSearching(true);
    setFeedbackError(null);
    try {
      const lower = q.toLowerCase();
      const [firestoreMatches, serverMatches] = await Promise.all([
        searchCertificatesInFirestore(q).catch(() => []),
        searchServerCertificates(q).catch(() => []),
      ]);
      const localMatches = publicCertificates.filter(
        (c) =>
          c.verificationCode.toLowerCase().includes(lower) ||
          c.studentNameLower.includes(lower) ||
          (c.studentNumber ?? '').toLowerCase().includes(lower)
      );

      const mergedMap = new Map<string, CertificateRecord>();
      [...firestoreMatches, ...serverMatches, ...localMatches].forEach((c) =>
        mergedMap.set(c.id, c)
      );
      setMatchedCerts(Array.from(mergedMap.values()));

      const driveHits = driveFiles.filter((f) =>
        f.name.toLowerCase().includes(lower)
      );
      setMatchedDriveFiles(driveHits);
      setHasSearched(true);

      await Promise.all([
        logAccessEvent({
          action: 'verify',
          targetType: 'certificate',
          targetLabel: q,
          details: `Pesquisa efetuada: ${mergedMap.size} certificado(s) e ${driveHits.length} arquivo(s) no Drive`,
        }),
        sendServerAuditLog(null, {
          action: 'verify',
          targetType: 'certificate',
          targetLabel: q,
          details: `Pesquisa efetuada: ${mergedMap.size} certificado(s)`,
        }),
      ]);
    } catch (err) {
      setFeedbackError(
        err instanceof Error ? err.message : 'Não foi possível concluir a pesquisa.'
      );
    } finally {
      setSearching(false);
    }
  };

  const handleDownloadPdf = async (cert: CertificateRecord) => {
    setDownloadingId(`${cert.id}-pdf`);
    setFeedbackError(null);
    try {
      if (cert.driveFileId && driveToken && cert.fileType === 'pdf') {
        await downloadDriveFileBlob(
          driveToken,
          cert.driveFileId,
          'application/pdf',
          `${cert.verificationCode}_${cert.studentName}.pdf`
        );
      } else {
        const blob = await generatePdfCertificateBlob(cert);
        triggerBlobDownload(blob, `${cert.verificationCode}_${cert.studentName}.pdf`);
      }
      await Promise.all([
        logAccessEvent({
          action: 'download',
          targetType: 'certificate',
          targetId: cert.id,
          targetLabel: `${cert.verificationCode} · ${cert.studentName}`,
          categoryCode: cert.categoryCode,
          details: 'Download do certificado em PDF',
        }),
        sendServerAuditLog(null, {
          action: 'download',
          targetType: 'certificate',
          targetId: cert.id,
          targetLabel: `${cert.verificationCode} · ${cert.studentName}`,
          categoryCode: cert.categoryCode,
          details: 'Download em PDF',
        }),
      ]);
    } catch (err) {
      setFeedbackError(
        err instanceof Error ? err.message : 'Erro ao transferir PDF.'
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadDocx = async (cert: CertificateRecord) => {
    setDownloadingId(`${cert.id}-docx`);
    setFeedbackError(null);
    try {
      const blob = await generateDocxCertificateBlob(cert);
      triggerBlobDownload(blob, `${cert.verificationCode}_${cert.studentName}.docx`);
      await Promise.all([
        logAccessEvent({
          action: 'download',
          targetType: 'certificate',
          targetId: cert.id,
          targetLabel: `${cert.verificationCode} · ${cert.studentName}`,
          categoryCode: cert.categoryCode,
          details: 'Download do certificado em Word (.docx)',
        }),
        sendServerAuditLog(null, {
          action: 'download',
          targetType: 'certificate',
          targetId: cert.id,
          targetLabel: `${cert.verificationCode} · ${cert.studentName}`,
          categoryCode: cert.categoryCode,
          details: 'Download em Word',
        }),
      ]);
    } catch (err) {
      setFeedbackError(
        err instanceof Error ? err.message : 'Erro ao transferir Word (.docx).'
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadDriveFile = async (file: DriveFileItem) => {
    if (!driveToken) {
      onRequestDriveLogin();
      return;
    }
    setDownloadingId(file.id);
    setFeedbackError(null);
    try {
      await downloadDriveFileBlob(driveToken, file.id, file.mimeType, file.name);
      await logAccessEvent({
        action: 'download',
        targetType: 'document',
        targetId: file.id,
        targetLabel: file.name,
        categoryCode: file.categoryCode,
        details: 'Transferência direta do Google Drive',
      });
    } catch (err) {
      setFeedbackError(
        err instanceof Error ? err.message : 'Erro ao transferir do Google Drive.'
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const visibleCertificates = hasSearched
    ? matchedCerts
    : showRecentList
      ? publicCertificates.slice(0, 6)
      : [];

  return (
    <section className="py-10">
      <div className="max-w-[1200px] mx-auto px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left Column: AEUR Identity + Verification Search */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-7 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center gap-3 mb-4">
                <img
                  src="/assets/aistudio/aeur_87aa4ea1.jpg"
                  alt="Emblema oficial da Associação dos Estudantes da Universidade Rovuma"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-full object-cover border border-[#0B245B]/25 dark:border-[#FACC15]/40 bg-white shrink-0"
                />
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#0B245B] dark:text-[#7FB2E5]">
                    Associação dos Estudantes da Universidade Rovuma
                  </p>
                  <p className="text-xs text-[#CA8A04] dark:text-[#FACC15] font-semibold">
                    Campus de Nacala · Portal Oficial de Certificação
                  </p>
                </div>
              </div>

              <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-semibold text-slate-950 dark:text-slate-50 leading-[1.12] tracking-tight text-balance mb-4">
                Verificação e Download de Certificados
              </h1>
              <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl mb-6">
                Consulte a autenticidade e transfira os seus certificados em PDF
                ou Word através do código de verificação, número de estudante ou
                nome completo, com integração ao Google Drive oficial.
              </p>

              {/* Search Bar */}
              <form
                onSubmit={handleSearch}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2 flex flex-col sm:flex-row gap-2 mb-4 shadow-xs transition-colors"
              >
                <div className="relative flex-1 flex items-center">
                  <Search className="w-4 h-4 text-slate-400 ml-3 shrink-0" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Código de verificação (ex: AEUR-2026-01-...) ou Nome completo"
                    className="w-full px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-transparent focus:outline-none"
                    aria-label="Pesquisar certificado por código ou nome completo"
                  />
                </div>
                <motion.button
                  type="submit"
                  disabled={searching}
                  whileTap={{ scale: 0.98 }}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] dark:hover:bg-[#3A6FA6] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {searching ? 'A pesquisar...' : 'Pesquisar'}
                </motion.button>
              </form>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
                <button
                  type="button"
                  onClick={() => setShowRecentList((prev) => !prev)}
                  className="font-semibold text-[#0B245B] dark:text-[#FACC15] hover:underline cursor-pointer"
                >
                  {showRecentList
                    ? 'Ocultar lista recente'
                    : `Ver certificados recentes (${publicCertificates.length})`}
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onGoToRepository}
                  className="font-semibold text-[#4A83BD] dark:text-[#7FB2E5] hover:text-[#0B245B] dark:hover:text-white hover:underline cursor-pointer"
                >
                  Explorar pastas 00–07
                </button>
                <span aria-hidden="true">·</span>
                <a
                  href={ROOT_DRIVE_FOLDER_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-[#0B245B] dark:hover:text-white font-medium"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Drive Oficial
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            {feedbackError && (
              <div className="mt-4 p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-xs text-red-800 dark:text-red-200">
                {feedbackError}
              </div>
            )}
          </motion.div>

          {/* Right Column: Real Universidade Rovuma Campus Photo */}
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.35, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-5 flex"
          >
            <div className="w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 relative min-h-[270px] group">
              <img
                src="/assets/aistudio/Picsart_26-10-21_11-53-02-482_4f92682f.jpg"
                alt="Edifício da Universidade Rovuma – Campus Nacala"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover lg:absolute lg:inset-0 transition-transform duration-500 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0B245B]/85 via-[#0B245B]/20 to-transparent flex flex-col justify-end p-5">
                <p className="text-xs font-semibold text-[#FACC15]">
                  Universidade Rovuma · Campus Nacala
                </p>
                <p className="text-sm font-semibold text-white mt-0.5">
                  Repositório Digital Oficial da Associação dos Estudantes
                </p>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Results appear only when searched or explicitly toggled */}
        <AnimatePresence>
          {(hasSearched || showRecentList) && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
              className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800"
            >
              <div className="flex items-center justify-between gap-4 mb-4">
                <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                  {hasSearched
                    ? `Resultados encontrados (${matchedCerts.length + matchedDriveFiles.length})`
                    : `Certificados recentes (${visibleCertificates.length})`}
                </h2>
                {hasSearched && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setHasSearched(false);
                      setMatchedCerts([]);
                      setMatchedDriveFiles([]);
                    }}
                    className="text-xs font-semibold text-[#0B245B] dark:text-[#FACC15] hover:underline cursor-pointer"
                  >
                    Limpar pesquisa
                  </button>
                )}
              </div>

              {hasSearched &&
              matchedCerts.length === 0 &&
              matchedDriveFiles.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center">
                  <ShieldCheck className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    Nenhum certificado encontrado para "{searchQuery}"
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                    Confirme o código de verificação ou nome completo. Para esclarecimentos, clique no menu Suporte para falar com o coordenador.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {visibleCertificates.map((cert, idx) => {
                    const statusMeta = getStatusMeta(cert.status);
                    const StatusIcon = statusMeta.Icon;
                    const canDownload =
                      cert.status === 'Emitido' ||
                      cert.status === 'Disponível' ||
                      cert.status === 'Entregue';

                    return (
                      <motion.article
                        key={cert.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.2, delay: Math.min(idx * 0.04, 0.2) }}
                        whileHover={{ y: -2 }}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400 mb-2">
                            <span className="font-mono-tabular font-semibold text-[#0B245B] dark:text-[#FACC15]">
                              {cert.verificationCode}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 font-semibold ${statusMeta.colorClass}`}
                            >
                              <StatusIcon className="w-3.5 h-3.5" />
                              {statusMeta.label}
                            </span>
                          </div>

                          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                            {cert.studentName}
                          </h3>
                          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                            {cert.eventTitle}
                          </p>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mt-2">
                            <span>
                              {cert.categoryCode} · {cert.categoryName}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular">{cert.issueDate}</span>
                            {cert.studentNumber && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-tabular">
                                  Est. {cert.studentNumber}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                          <button
                            type="button"
                            disabled={!canDownload || downloadingId === `${cert.id}-pdf`}
                            onClick={() => handleDownloadPdf(cert)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {downloadingId === `${cert.id}-pdf`
                              ? 'A gerar PDF...'
                              : 'Baixar PDF'}
                          </button>

                          <button
                            type="button"
                            disabled={!canDownload || downloadingId === `${cert.id}-docx`}
                            onClick={() => handleDownloadDocx(cert)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            {downloadingId === `${cert.id}-docx`
                              ? 'A gerar Word...'
                              : 'Baixar Word'}
                          </button>

                          {cert.driveWebViewLink && (
                            <a
                              href={cert.driveWebViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-[#4A83BD] dark:text-[#7FB2E5] hover:text-[#0B245B] dark:hover:text-white ml-auto"
                            >
                              Drive
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </motion.article>
                    );
                  })}

                  {hasSearched &&
                    matchedDriveFiles.map((file) => (
                      <motion.article
                        key={`drive-${file.id}`}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        whileHover={{ y: -2 }}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400 mb-2">
                            <span className="font-semibold text-[#0B245B] dark:text-[#FACC15]">
                              Google Drive · Pasta {file.categoryCode ?? 'Raiz'}
                            </span>
                            <span>
                              {formatDriveFileTypeLabel(file.mimeType, file.name)}
                            </span>
                          </div>
                          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 break-words">
                            {file.name}
                          </h3>
                          {file.modifiedTime && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono-tabular">
                              Atualizado em {file.modifiedTime.slice(0, 10)}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => handleDownloadDriveFile(file)}
                            disabled={downloadingId === file.id}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] transition-colors cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {downloadingId === file.id
                              ? 'A transferir...'
                              : 'Transferir do Drive'}
                          </button>
                          {file.webViewLink && (
                            <a
                              href={file.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-[#4A83BD] dark:text-[#7FB2E5] hover:text-[#0B245B] dark:hover:text-white ml-auto"
                            >
                              Ver no Drive
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </motion.article>
                    ))}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
};
