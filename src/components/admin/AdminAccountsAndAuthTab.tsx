import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CloudUpload,
  Copy,
  Crown,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  Mail,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AdminSessionInfo,
  CAMPUS_AUTHORIZATION_EMAIL,
  CertificateIssuanceRequest,
  DriveExportRequest,
  RegisteredAccountRecord,
  ROOT_DRIVE_FOLDER_URL,
} from '../../types/repository';
import {
  approveCertificateIssuanceRequest,
  approveDriveExportRequest,
  authorizeOnlineAccount,
  markAccountEmailDispatched,
  rejectCertificateIssuanceRequest,
  rejectDriveExportRequest,
  resetUserAccountPassword,
  submitDriveExportRequest,
} from '../../lib/adminApi';
import {
  generateDocxCertificateBlob,
  generatePdfCertificateBlob,
  generateRegisteredAccountsExcelBlob,
  triggerBlobDownload,
} from '../../lib/certificateGenerator';
import { uploadFileToDrive } from '../../lib/driveApi';
import {
  buildExcelDispatchEmail,
  buildMailtoHref,
  buildStudentRegistrationEmail,
  sendGmailEmailWithAttachment,
  sendGmailPlainEmail,
} from '../../lib/gmailApi';
import { createCertificateRecord, logAccessEvent } from '../../lib/repositoryService';
import {
  EmailConfirmationDetails,
  EmailDispatchConfirmModal,
} from '../EmailDispatchConfirmModal';

interface AdminAccountsAndAuthTabProps {
  adminToken: string;
  adminSession: AdminSessionInfo;
  isFirebaseAdmin: boolean;
  driveToken: string | null;
  registeredAccounts: RegisteredAccountRecord[];
  certificateRequests: CertificateIssuanceRequest[];
  driveExportRequests: DriveExportRequest[];
  onSignInGoogle: () => void;
  onAuthorizeWorkspace?: () => Promise<string | null>;
  onDriveSync: () => void;
  onRefreshServerData: () => void;
}

export const AdminAccountsAndAuthTab: React.FC<AdminAccountsAndAuthTabProps> = ({
  adminToken,
  adminSession,
  isFirebaseAdmin,
  driveToken,
  registeredAccounts,
  certificateRequests,
  driveExportRequests,
  onSignInGoogle,
  onAuthorizeWorkspace,
  onDriveSync,
  onRefreshServerData,
}) => {
  const isSupreme = adminSession.authority === 'supreme';
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [exportNotes, setExportNotes] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [accountFilter, setAccountFilter] = useState<
    'all' | 'offline' | 'online' | 'offline+online'
  >('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
    mailtoHref?: string;
    mailtoLabel?: string;
  } | null>(null);

  // User Credential Recovery Panel State
  const [recoveryTarget, setRecoveryTarget] = useState<RegisteredAccountRecord | null>(
    null
  );
  const [customRecoveryPassword, setCustomRecoveryPassword] = useState('');
  const [issuedRecovery, setIssuedRecovery] = useState<{
    username: string;
    fullName: string;
    temporaryPassword: string;
  } | null>(null);
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  // Explicit Gmail Confirmation Modal State
  const [confirmEmailAction, setConfirmEmailAction] = useState<{
    details: EmailConfirmationDetails;
    run: () => Promise<void>;
  } | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);

  const filteredAccounts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return registeredAccounts.filter((a) => {
      if (accountFilter !== 'all' && a.accountType !== accountFilter) return false;
      if (!q) return true;
      return (
        a.fullName.toLowerCase().includes(q) ||
        a.username.toLowerCase().includes(q) ||
        (a.course || '').toLowerCase().includes(q) ||
        (a.studentNumber || '').toLowerCase().includes(q) ||
        (a.email || '').toLowerCase().includes(q) ||
        (a.linkedOnlineEmail || '').toLowerCase().includes(q)
      );
    });
  }, [registeredAccounts, accountFilter, searchTerm]);

  const pendingCertRequests = useMemo(
    () => certificateRequests.filter((r) => r.status === 'pending_coordinator'),
    [certificateRequests]
  );

  const pendingDriveRequests = useMemo(
    () => driveExportRequests.filter((r) => r.status === 'pending_coordinator'),
    [driveExportRequests]
  );

  const toggleAccount = (id: string) => {
    setSelectedAccountIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleAllAccounts = () => {
    if (selectedAccountIds.length === filteredAccounts.length) {
      setSelectedAccountIds([]);
    } else {
      setSelectedAccountIds(filteredAccounts.map((a) => a.id));
    }
  };

  const handleResetUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryTarget) return;
    setBusyId(`recover-${recoveryTarget.id}`);
    setFeedback(null);
    setCopiedRecovery(false);
    try {
      const res = await resetUserAccountPassword(
        adminToken,
        recoveryTarget.id,
        customRecoveryPassword.trim() || undefined
      );
      setIssuedRecovery({
        username: res.account.username,
        fullName: res.account.fullName,
        temporaryPassword: res.temporaryPassword,
      });
      setCustomRecoveryPassword('');
      onRefreshServerData();
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Não foi possível gerar a senha de recuperação.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyRecovery = async () => {
    if (!issuedRecovery) return;
    const text = `AEUR Campus Nacala - Recuperação de Acesso\nNome: ${issuedRecovery.fullName}\nID de Utilizador: ${issuedRecovery.username}\nNova Senha Temporária: ${issuedRecovery.temporaryPassword}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedRecovery(true);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleApproveCertRequest = async (reqItem: CertificateIssuanceRequest) => {
    if (!isSupreme) return;
    setBusyId(reqItem.id);
    setFeedback(null);
    try {
      const driveResults: Array<{
        driveFileId?: string;
        driveWebViewLink?: string;
        driveDownloadLink?: string;
      }> = [];

      for (const cert of reqItem.certificates) {
        let driveFileId: string | undefined;
        let driveWebViewLink: string | undefined;
        let driveDownloadLink: string | undefined;

        if (driveToken) {
          const blob =
            reqItem.outputFormat === 'docx'
              ? await generateDocxCertificateBlob(cert)
              : await generatePdfCertificateBlob(cert);
          const fileName = `${cert.verificationCode}_${cert.studentName.replace(
            /\s+/g,
            '_'
          )}.${reqItem.outputFormat}`;
          const uploaded = await uploadFileToDrive(
            driveToken,
            blob,
            fileName,
            reqItem.outputFormat === 'docx'
              ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
              : 'application/pdf',
            cert.categoryCode
          );
          driveFileId = uploaded.id;
          driveWebViewLink = uploaded.webViewLink;
          driveDownloadLink = uploaded.webContentLink;
        }

        driveResults.push({ driveFileId, driveWebViewLink, driveDownloadLink });
      }

      const { publishedCertificates } = await approveCertificateIssuanceRequest(
        adminToken,
        reqItem.id,
        {
          reviewNotes: `Autorizado por ${adminSession.fullName}`,
          driveResults,
        }
      );

      if (isFirebaseAdmin) {
        for (const pub of publishedCertificates) {
          await createCertificateRecord({
            verificationCode: pub.verificationCode,
            studentName: pub.studentName,
            studentNumber: pub.studentNumber,
            categoryCode: pub.categoryCode,
            categoryName: pub.categoryName,
            eventTitle: pub.eventTitle,
            issueDate: pub.issueDate,
            status: 'Disponível',
            fileType: pub.fileType,
            driveFileId: pub.driveFileId,
            driveWebViewLink: pub.driveWebViewLink,
            driveDownloadLink: pub.driveDownloadLink,
            templateName: pub.templateName,
            workloadHours: pub.workloadHours,
            isPublic: true,
          }).catch(() => undefined);
        }
        await logAccessEvent({
          action: 'authorization',
          targetType: 'authorization',
          targetId: reqItem.id,
          targetLabel: `Autorização de ${publishedCertificates.length} certificado(s)`,
          details: `Coordenador aprovou pedido de ${reqItem.requestedByName}`,
        }).catch(() => undefined);
      }

      if (driveToken) onDriveSync();
      onRefreshServerData();
      setFeedback({
        type: 'ok',
        text: `${publishedCertificates.length} certificado(s) de ${reqItem.requestedByName} autorizados e publicados no repositório${driveToken ? ' e no Google Drive' : ''}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao autorizar emissão.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectCertRequest = async (reqItem: CertificateIssuanceRequest) => {
    if (!isSupreme) return;
    setBusyId(reqItem.id);
    setFeedback(null);
    try {
      await rejectCertificateIssuanceRequest(
        adminToken,
        reqItem.id,
        `Recusado pelo Coordenador ${adminSession.fullName}`
      );
      onRefreshServerData();
      setFeedback({
        type: 'ok',
        text: `Pedido de emissão de ${reqItem.requestedByName} marcado como recusado.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao recusar pedido.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitOrExecuteAccountsDrive = async () => {
    if (selectedAccountIds.length === 0) {
      setFeedback({
        type: 'err',
        text: 'Selecione pelo menos uma conta registada na tabela abaixo.',
      });
      return;
    }

    setBusyId('drive-accounts-action');
    setFeedback(null);

    try {
      const selectedAccounts = registeredAccounts.filter((a) =>
        selectedAccountIds.includes(a.id)
      );

      let driveFileId: string | undefined;
      let driveWebViewLink: string | undefined;

      if (isSupreme && driveToken) {
        const blob = generateRegisteredAccountsExcelBlob(
          selectedAccounts,
          adminSession.fullName
        );
        const fileName = `AEUR_Contas_Registadas_${new Date()
          .toISOString()
          .slice(0, 10)}.xlsx`;
        const uploaded = await uploadFileToDrive(
          driveToken,
          blob,
          fileName,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          '06'
        );
        driveFileId = uploaded.id;
        driveWebViewLink = uploaded.webViewLink;
        onDriveSync();
      }

      const req = await submitDriveExportRequest(adminToken, {
        accountIds: selectedAccountIds,
        notes:
          exportNotes.trim() ||
          `Exportação de ${selectedAccountIds.length} conta(s) registada(s)`,
        driveFileId,
        driveWebViewLink,
      });

      setSelectedAccountIds([]);
      setExportNotes('');
      onRefreshServerData();

      if (isSupreme) {
        setFeedback({
          type: 'ok',
          text: driveFileId
            ? `${selectedAccounts.length} conta(s) autorizada(s) e enviada(s) para a pasta 06 do Google Drive oficial.`
            : `${selectedAccounts.length} conta(s) autorizada(s) pelo Coordenador. Conecte o Google Drive acima se desejar enviar o ficheiro .xlsx diretamente.`,
        });
      } else {
        setFeedback({
          type: 'ok',
          text: `Pedido #${req.id.slice(-6)} enviado para autorização do Coordenador Pedro Julião da Costa Nobre Júnior.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Erro ao processar envio de contas ao Google Drive.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveDriveRequest = async (dReq: DriveExportRequest) => {
    if (!isSupreme) return;
    setBusyId(dReq.id);
    setFeedback(null);
    try {
      const targetAccounts = registeredAccounts.filter((a) =>
        dReq.accountIds.includes(a.id)
      );
      let driveFileId: string | undefined;
      let driveWebViewLink: string | undefined;

      if (driveToken && targetAccounts.length > 0) {
        const blob = generateRegisteredAccountsExcelBlob(
          targetAccounts,
          adminSession.fullName
        );
        const fileName = `AEUR_Contas_Autorizadas_${dReq.requestedByCargo.replace(
          /\s+/g,
          '_'
        )}_${new Date().toISOString().slice(0, 10)}.xlsx`;
        const uploaded = await uploadFileToDrive(
          driveToken,
          blob,
          fileName,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          '06'
        );
        driveFileId = uploaded.id;
        driveWebViewLink = uploaded.webViewLink;
        onDriveSync();
      }

      await approveDriveExportRequest(adminToken, dReq.id, {
        reviewNotes: `Autorizado por ${adminSession.fullName}`,
        driveFileId,
        driveWebViewLink,
      });

      onRefreshServerData();
      setFeedback({
        type: 'ok',
        text: driveFileId
          ? `Pedido de ${dReq.requestedByName} autorizado e enviado para o Google Drive oficial.`
          : `Pedido de ${dReq.requestedByName} autorizado pelo Coordenador.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao autorizar pedido.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectDriveRequest = async (dReq: DriveExportRequest) => {
    if (!isSupreme) return;
    setBusyId(dReq.id);
    setFeedback(null);
    try {
      await rejectDriveExportRequest(
        adminToken,
        dReq.id,
        `Recusado pelo Coordenador ${adminSession.fullName}`
      );
      onRefreshServerData();
      setFeedback({
        type: 'ok',
        text: `Solicitação de envio ao Drive de ${dReq.requestedByName} recusada.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao recusar pedido.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadSelectedExcel = () => {
    const list =
      selectedAccountIds.length > 0
        ? registeredAccounts.filter((a) => selectedAccountIds.includes(a.id))
        : filteredAccounts;
    if (list.length === 0) return;
    const blob = generateRegisteredAccountsExcelBlob(list, adminSession.fullName);
    triggerBlobDownload(
      blob,
      `AEUR_Contas_Registadas_${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  };

  const handleRequestSendExcelToCampusEmail = () => {
    const list =
      selectedAccountIds.length > 0
        ? registeredAccounts.filter((a) => selectedAccountIds.includes(a.id))
        : registeredAccounts;
    if (list.length === 0) {
      setFeedback({
        type: 'err',
        text: 'Ainda não existem contas cadastradas para enviar em Excel.',
      });
      return;
    }

    const fileName = `AEUR_Utilizadores_Cadastrados_${new Date()
      .toISOString()
      .slice(0, 10)}.xlsx`;
    const mailMeta = buildExcelDispatchEmail(list);

    setConfirmEmailAction({
      details: {
        title: `Enviar Lista Excel para ${CAMPUS_AUTHORIZATION_EMAIL}`,
        description: `Confirme o envio da folha Excel com ${list.length} utilizador(es) cadastrado(s) (nome completo, curso, número de estudante, e-mail e estado de autorização) para o e-mail oficial do campus.`,
        recipients: [CAMPUS_AUTHORIZATION_EMAIL],
        subject: mailMeta.subject,
        attachmentName: fileName,
        confirmLabel: 'Enviar Excel pelo Gmail',
        fallbackMailtoHref: buildMailtoHref({
          to: CAMPUS_AUTHORIZATION_EMAIL,
          subject: mailMeta.subject,
          bodyText: mailMeta.bodyText,
        }),
      },
      run: async () => {
        const activeToken = driveToken || (await onAuthorizeWorkspace?.());
        if (!activeToken) {
          setFeedback({
            type: 'ok',
            text: `Folha Excel pronta. Descarregue a lista e envie por e-mail para ${CAMPUS_AUTHORIZATION_EMAIL} pelo botão ao lado.`,
            mailtoHref: buildMailtoHref({
              to: CAMPUS_AUTHORIZATION_EMAIL,
              subject: mailMeta.subject,
              bodyText: mailMeta.bodyText,
            }),
            mailtoLabel: 'Enviar E-mail Agora',
          });
          return;
        }
        const blob = generateRegisteredAccountsExcelBlob(
          list,
          adminSession.fullName
        );
        await sendGmailEmailWithAttachment(activeToken, {
          to: CAMPUS_AUTHORIZATION_EMAIL,
          subject: mailMeta.subject,
          bodyText: mailMeta.bodyText,
          fileName,
          mimeType:
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          blob,
        });
        if (list[0]) {
          await markAccountEmailDispatched(
            list[0].id,
            adminToken,
            `Lista Excel (${list.length} utilizadores) enviada para ${CAMPUS_AUTHORIZATION_EMAIL}`
          ).catch(() => undefined);
        }
        onRefreshServerData();
        setFeedback({
          type: 'ok',
          text: `Lista Excel com ${list.length} utilizador(es) enviada com sucesso para ${CAMPUS_AUTHORIZATION_EMAIL}.`,
        });
      },
    });
  };

  const handleAuthorizeOnlineAccount = async (
    acc: RegisteredAccountRecord,
    decision: 'approve' | 'reject'
  ) => {
    setBusyId(`online-auth-${acc.id}`);
    setFeedback(null);
    try {
      const { account: updated, deliveredViaEmail } =
        await authorizeOnlineAccount(acc.id, decision, {
          adminToken,
        });
      onRefreshServerData();

      const recipient =
        updated.email ||
        updated.linkedOnlineEmail ||
        acc.email ||
        acc.linkedOnlineEmail;
      if (decision === 'approve' && recipient) {
        const approvedPayload = {
          ...updated,
          onlineAuthStatus: 'authorized_by_campus_email' as const,
        };
        const mailMeta = buildStudentRegistrationEmail(approvedPayload);
        const fallbackMailtoHref = buildMailtoHref({
          to: recipient,
          cc: CAMPUS_AUTHORIZATION_EMAIL,
          subject: mailMeta.subject,
          bodyText: mailMeta.bodyText,
        });

        if (deliveredViaEmail) {
          setFeedback({
            type: 'ok',
            text: `Ligação online de ${acc.fullName} autorizada e confirmação "usuário já foi cadastrado e autorizado" enviada para ${recipient}.`,
          });
          return;
        }

        if (driveToken) {
          setConfirmEmailAction({
            details: {
              title: 'Notificar Estudante: Cadastrado e Autorizado',
              description: `A ligação online de ${updated.fullName} foi autorizada por ${CAMPUS_AUTHORIZATION_EMAIL}. Confirme o envio adicional via Gmail ao utilizador informando que já foi cadastrado e autorizado.`,
              recipients: [recipient],
              subject: mailMeta.subject,
              confirmLabel: 'Confirmar e Enviar E-mail',
              fallbackMailtoHref,
            },
            run: async () => {
              await sendGmailPlainEmail(driveToken, {
                to: recipient,
                subject: mailMeta.subject,
                bodyText: mailMeta.bodyText,
              });
              await markAccountEmailDispatched(
                updated.id,
                adminToken,
                `Confirmação de que o usuário já foi cadastrado e autorizado enviada para ${recipient}`
              ).catch(() => undefined);
              onRefreshServerData();
              setFeedback({
                type: 'ok',
                text: `Autorização concluída e e-mail "usuário já foi cadastrado e autorizado" enviado para ${recipient}.`,
              });
            },
          });
          return;
        }

        setFeedback({
          type: 'ok',
          text: `Ligação online de ${acc.fullName} autorizada (${CAMPUS_AUTHORIZATION_EMAIL}) e confirmação "usuário já foi cadastrado e autorizado" registada no portal do estudante.`,
          mailtoHref: fallbackMailtoHref,
          mailtoLabel: 'Enviar também por App de E-mail',
        });
        return;
      }

      setFeedback({
        type: 'ok',
        text:
          decision === 'approve'
            ? `Ligação online de ${acc.fullName} autorizada (${CAMPUS_AUTHORIZATION_EMAIL}).`
            : `Ligação online de ${acc.fullName} marcada como recusada.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Não foi possível atualizar a autorização.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Authority Header Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          {isSupreme ? (
            <Crown className="w-5 h-5 text-[#CA8A04] dark:text-[#FACC15] shrink-0 mt-0.5" />
          ) : (
            <ShieldAlert className="w-5 h-5 text-[#4A83BD] shrink-0 mt-0.5" />
          )}
          <div>
            <h2 className="font-display text-lg font-semibold text-[#0B245B] dark:text-slate-100">
              {isSupreme
                ? 'Autoridade Máxima de Coordenação (Pedro Julião da Costa Nobre Júnior)'
                : `${adminSession.cargo} · Fluxo de Autorização com o Coordenador`}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
              {isSupreme
                ? 'Pode aprovar emissões, exportar contas para o Google Drive e recuperar nomes de utilizador ou senhas de acesso de qualquer estudante cadastrado.'
                : 'Todas as contas online e offline aparecem abaixo para consulta de nome de utilizador, recuperação de senha e pedido de envio autorizado ao Google Drive.'}
            </p>
          </div>
        </div>

        {!driveToken && (
          <button
            type="button"
            onClick={onSignInGoogle}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] shrink-0 cursor-pointer"
          >
            Conectar Google Drive
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex flex-wrap items-center justify-between gap-3 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'
          }`}
        >
          <span>{feedback.text}</span>
          {feedback.mailtoHref && (
            <a
              href={feedback.mailtoHref}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B245B] dark:bg-[#4A83BD] text-white font-semibold hover:bg-[#081A44] shrink-0"
            >
              <Mail className="w-3.5 h-3.5" />
              {feedback.mailtoLabel || 'Enviar E-mail'}
            </a>
          )}
        </div>
      )}

      {/* Section 1: Certificate Issuance Requests */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="font-display text-lg font-semibold text-[#0B245B] dark:text-slate-100 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#CA8A04] dark:text-[#FACC15]" />
            Autorizações de Emissão de Certificados ({pendingCertRequests.length} pendentes)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pedidos preparados pela Vice-Coordenação ou Secretaria que aguardam validação do Coordenador.
          </p>
        </div>

        {certificateRequests.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-4 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg text-center">
            Nenhum pedido de emissão submetido até ao momento.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {certificateRequests.map((reqItem) => {
              const isPending = reqItem.status === 'pending_coordinator';
              return (
                <div
                  key={reqItem.id}
                  className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {reqItem.requestedByName} ({reqItem.requestedByCargo})
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                        {reqItem.certificates.length} certificado(s) (
                        {reqItem.outputFormat.toUpperCase()})
                      </span>
                      <span className="text-slate-400">·</span>
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          reqItem.status === 'approved'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : reqItem.status === 'rejected'
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {reqItem.status === 'approved' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : reqItem.status === 'rejected' ? (
                          <XCircle className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        {reqItem.status === 'approved'
                          ? 'Autorizado e Publicado'
                          : reqItem.status === 'rejected'
                            ? 'Recusado'
                            : 'Aguardando Pedro Julião'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {reqItem.certificates
                        .slice(0, 4)
                        .map((c) => `${c.studentName} (${c.verificationCode})`)
                        .join(' · ')}
                      {reqItem.certificates.length > 4
                        ? ` +${reqItem.certificates.length - 4} mais`
                        : ''}
                    </p>
                  </div>

                  {isPending && isSupreme && (
                    <div className="flex items-center gap-2 shrink-0">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        disabled={busyId === reqItem.id}
                        onClick={() => handleApproveCertRequest(reqItem)}
                        className="px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] rounded-lg hover:bg-[#166534] cursor-pointer disabled:opacity-60"
                      >
                        {busyId === reqItem.id ? 'A publicar...' : 'Autorizar e Emitir'}
                      </motion.button>
                      <button
                        type="button"
                        disabled={busyId === reqItem.id}
                        onClick={() => handleRejectCertRequest(reqItem)}
                        className="px-3 py-2 text-xs font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-lg hover:bg-red-100 cursor-pointer disabled:opacity-60"
                      >
                        Recusar
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section 2: Registered Accounts, Username Lookup, Password Recovery & Drive Export */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#0B245B] dark:text-slate-100 flex items-center gap-2">
              <Users className="w-5 h-5 text-[#4A83BD]" />
              Contas Registadas e Recuperação de Acesso ({registeredAccounts.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Consulte o nome completo e ID de utilizador caso algum estudante perca o acesso, redefina a senha de recuperação ou envie o registo para o Google Drive.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-slate-400 ml-2.5 absolute" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Procurar nome ou utilizador..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 w-52 focus:outline-none focus:border-[#0B245B]"
              />
            </div>

            <select
              value={accountFilter}
              onChange={(e) =>
                setAccountFilter(
                  e.target.value as 'all' | 'offline' | 'online' | 'offline+online'
                )
              }
              className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
            >
              <option value="all">Todas as contas</option>
              <option value="offline">Apenas Offline</option>
              <option value="online">Apenas Online (Google)</option>
              <option value="offline+online">Offline + Online</option>
            </select>

            <button
              type="button"
              onClick={handleDownloadSelectedExcel}
              disabled={filteredAccounts.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Exportar Excel
            </button>

            <button
              type="button"
              onClick={handleRequestSendExcelToCampusEmail}
              disabled={registeredAccounts.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-50"
            >
              <Mail className="w-3.5 h-3.5" />
              Enviar Excel para {CAMPUS_AUTHORIZATION_EMAIL}
            </button>
          </div>
        </div>

        {/* Inline Recovery Drawer when Admin clicks "Recuperar Acesso" */}
        <AnimatePresence>
          {recoveryTarget && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4" />
                    Recuperação de Acesso para {recoveryTarget.fullName}
                  </p>
                  <p className="text-xs text-slate-700 dark:text-slate-300 mt-1">
                    ID de Utilizador registado:{' '}
                    <span className="font-mono-tabular font-bold text-[#0B245B] dark:text-[#FACC15]">
                      {recoveryTarget.username}
                    </span>{' '}
                    · N.º Estudante: {recoveryTarget.studentNumber || '—'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryTarget(null);
                    setIssuedRecovery(null);
                    setCustomRecoveryPassword('');
                  }}
                  className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                >
                  Fechar
                </button>
              </div>

              {!issuedRecovery ? (
                <form
                  onSubmit={handleResetUserPassword}
                  className="flex flex-col sm:flex-row sm:items-center gap-2.5"
                >
                  <input
                    type="text"
                    value={customRecoveryPassword}
                    onChange={(e) => setCustomRecoveryPassword(e.target.value)}
                    placeholder="Nova senha (ou deixe vazio para gerar código automático)"
                    className="flex-1 px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0B245B]"
                  />
                  <button
                    type="submit"
                    disabled={busyId === `recover-${recoveryTarget.id}`}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    {busyId === `recover-${recoveryTarget.id}`
                      ? 'A gerar...'
                      : 'Gerar Nova Senha de Recuperação'}
                  </button>
                </form>
              ) : (
                <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs space-y-0.5">
                    <p className="font-semibold text-emerald-800 dark:text-emerald-400">
                      Credenciais de recuperação geradas com segurança:
                    </p>
                    <p className="text-slate-700 dark:text-slate-200 font-mono-tabular">
                      Utilizador: <strong>{issuedRecovery.username}</strong> · Nova
                      Senha Temporária:{' '}
                      <strong className="text-[#0B245B] dark:text-[#FACC15]">
                        {issuedRecovery.temporaryPassword}
                      </strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyRecovery}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B245B] dark:text-slate-100 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedRecovery ? 'Copiado!' : 'Copiar Dados'}
                  </button>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Action Strip to Request or Execute Google Drive Export */}
        <div className="p-4 rounded-xl bg-[#F6F8FB] dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex-1 flex flex-col sm:flex-row sm:items-center gap-3">
            <span className="text-xs font-semibold text-[#0B245B] dark:text-slate-100 shrink-0">
              {selectedAccountIds.length} selecionada(s)
            </span>
            <input
              type="text"
              value={exportNotes}
              onChange={(e) => setExportNotes(e.target.value)}
              placeholder="Nota ou justificativa para envio ao Google Drive (opcional)"
              className="flex-1 px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0B245B]"
            />
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            disabled={
              busyId === 'drive-accounts-action' || selectedAccountIds.length === 0
            }
            onClick={handleSubmitOrExecuteAccountsDrive}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <CloudUpload className="w-4 h-4" />
            {isSupreme
              ? driveToken
                ? 'Autorizar e Enviar ao Google Drive'
                : 'Autorizar Exportação Drive'
              : 'Pedir Autorização ao Coordenador (Drive)'}
          </motion.button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-3">
                  <input
                    type="checkbox"
                    checked={
                      filteredAccounts.length > 0 &&
                      selectedAccountIds.length === filteredAccounts.length
                    }
                    onChange={toggleAllAccounts}
                    aria-label="Selecionar todas as contas"
                  />
                </th>
                <th className="py-2.5 px-3 font-semibold">Nome, Curso e Utilizador</th>
                <th className="py-2.5 px-3 font-semibold">N.º Estudante</th>
                <th className="py-2.5 px-3 font-semibold">Autorização {CAMPUS_AUTHORIZATION_EMAIL}</th>
                <th className="py-2.5 px-3 font-semibold">Estado Drive</th>
                <th className="py-2.5 pl-3 text-right font-semibold">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredAccounts.map((acc) => (
                <tr
                  key={acc.id}
                  className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <td className="py-3 pr-3">
                    <input
                      type="checkbox"
                      checked={selectedAccountIds.includes(acc.id)}
                      onChange={() => toggleAccount(acc.id)}
                      aria-label={`Selecionar ${acc.fullName}`}
                    />
                  </td>
                  <td className="py-3 px-3">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {acc.fullName}
                    </p>
                    {acc.course && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        Curso: {acc.course}
                      </p>
                    )}
                    <p className="text-[11px] text-[#0B245B] dark:text-[#FACC15] font-mono-tabular">
                      Utilizador: {acc.username}
                      {acc.linkedOnlineEmail || acc.email
                        ? ` · ${acc.linkedOnlineEmail || acc.email}`
                        : ''}
                    </p>
                  </td>
                  <td className="py-3 px-3 font-mono-tabular text-slate-700 dark:text-slate-300">
                    {acc.studentNumber || '—'}
                  </td>
                  <td className="py-3 px-3 text-slate-700 dark:text-slate-300">
                    <span
                      className={`font-semibold ${
                        acc.onlineAuthStatus === 'authorized_by_campus_email'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : acc.onlineAuthStatus === 'rejected'
                            ? 'text-red-700 dark:text-red-400'
                            : acc.onlineAuthStatus === 'pending_campus_email_auth'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {acc.onlineAuthStatus === 'authorized_by_campus_email'
                        ? 'Autorizado'
                        : acc.onlineAuthStatus === 'rejected'
                          ? 'Recusado'
                          : acc.onlineAuthStatus === 'pending_campus_email_auth'
                            ? 'Aguarda campusnacalaaeur@gmail.com'
                            : 'Apenas Offline'}
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      {acc.accountType === 'offline+online'
                        ? 'Offline + Online'
                        : acc.accountType === 'online'
                          ? 'Online Google'
                          : 'Offline Local'}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-semibold ${
                          acc.driveExportStatus === 'sent_to_drive'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : acc.driveExportStatus === 'pending_approval'
                              ? 'text-amber-700 dark:text-amber-400'
                              : acc.driveExportStatus === 'rejected'
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {acc.driveExportStatus === 'sent_to_drive'
                          ? 'Enviada ao Drive'
                          : acc.driveExportStatus === 'approved'
                            ? 'Autorizada'
                            : acc.driveExportStatus === 'pending_approval'
                              ? 'Aguardando Pedro'
                              : acc.driveExportStatus === 'rejected'
                                ? 'Recusada'
                                : 'Recebida pelos Admins'}
                      </span>
                      {acc.driveWebViewLink && (
                        <a
                          href={acc.driveWebViewLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#4A83BD] hover:underline inline-flex items-center gap-0.5"
                        >
                          Drive <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </td>
                  <td className="py-3 pl-3 text-right whitespace-nowrap space-x-1.5">
                    {acc.onlineAuthStatus === 'pending_campus_email_auth' && (
                      <button
                        type="button"
                        disabled={busyId === `online-auth-${acc.id}`}
                        onClick={() => handleAuthorizeOnlineAccount(acc, 'approve')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer disabled:opacity-60"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Autorizar Online
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setRecoveryTarget(acc);
                        setIssuedRecovery(null);
                        setCustomRecoveryPassword('');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0B245B] dark:text-[#7FB2E5] bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      Recuperar
                    </button>
                  </td>
                </tr>
              ))}
              {filteredAccounts.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="py-8 text-center text-slate-500 dark:text-slate-400 text-xs"
                  >
                    Nenhuma conta registada correspondente à pesquisa.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Drive Export Approval Queue */}
        {driveExportRequests.length > 0 && (
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Pedidos de Envio ao Google Drive ({pendingDriveRequests.length} pendentes)
              </h4>
              <a
                href={ROOT_DRIVE_FOLDER_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-[#4A83BD] hover:underline inline-flex items-center gap-1"
              >
                Abrir Pasta Drive <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {driveExportRequests.map((dReq) => (
                <div
                  key={dReq.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {dReq.requestedByName} ({dReq.requestedByCargo}) · {dReq.accountCount}{' '}
                      conta(s)
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      {dReq.notes || 'Exportação de registo de contas'} · Estado:{' '}
                      <span className="font-semibold">
                        {dReq.status === 'sent_to_drive'
                          ? 'Enviado ao Google Drive'
                          : dReq.status === 'approved'
                            ? 'Autorizado pelo Coordenador'
                            : dReq.status === 'rejected'
                              ? 'Recusado'
                              : 'Aguardando autorização do Coordenador'}
                      </span>
                    </p>
                  </div>

                  {dReq.status === 'pending_coordinator' && isSupreme && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === dReq.id}
                        onClick={() => handleApproveDriveRequest(dReq)}
                        className="px-3 py-1.5 font-semibold text-white bg-[#15803D] rounded-lg hover:bg-[#166534] cursor-pointer disabled:opacity-60"
                      >
                        {busyId === dReq.id
                          ? 'A enviar...'
                          : driveToken
                            ? 'Autorizar e Enviar ao Drive'
                            : 'Autorizar'}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === dReq.id}
                        onClick={() => handleRejectDriveRequest(dReq)}
                        className="px-3 py-1.5 font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-lg cursor-pointer disabled:opacity-60"
                      >
                        Recusar
                      </button>
                    </div>
                  )}

                  {dReq.driveWebViewLink && (
                    <a
                      href={dReq.driveWebViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#4A83BD] hover:underline shrink-0"
                    >
                      Ver Ficheiro no Drive <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <EmailDispatchConfirmModal
        open={Boolean(confirmEmailAction)}
        busy={sendingEmail}
        details={confirmEmailAction?.details ?? null}
        onConfirm={async () => {
          if (!confirmEmailAction) return;
          const fallbackHref = confirmEmailAction.details.fallbackMailtoHref;
          setSendingEmail(true);
          try {
            await confirmEmailAction.run();
            setConfirmEmailAction(null);
          } catch (err) {
            setFeedback({
              type: 'err',
              text:
                err instanceof Error
                  ? err.message
                  : 'Não foi possível enviar o e-mail pelo Gmail.',
              mailtoHref: fallbackHref,
              mailtoLabel: 'Enviar pelo App de E-mail',
            });
            setConfirmEmailAction(null);
          } finally {
            setSendingEmail(false);
          }
        }}
        onCancel={() => setConfirmEmailAction(null)}
      />
    </div>
  );
};
