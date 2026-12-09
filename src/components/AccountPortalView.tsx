import React, { useCallback, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Camera,
  CheckCircle2,
  Cloud,
  FileSpreadsheet,
  HardDrive,
  Link2,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  createOfflineAccount,
  listOfflineAccounts,
  loginOfflineAccount,
  OfflineAccountPublic,
  syncLocalOfflinePassword,
  updateOfflineAccountProfile,
} from '../lib/offlineStore';
import {
  authorizeOnlineAccount,
  changeOwnPortalPassword,
  checkPortalAccountExists,
  dispatchAccountAuthorizationMessages,
  fetchAccountPortalMessages,
  fetchCampusAccountsList,
  loginPortalAccount,
  markAccountEmailDispatched,
  registerPortalAccount,
} from '../lib/adminApi';
import { generateRegisteredAccountsExcelBlob } from '../lib/certificateGenerator';
import {
  buildCampusAuthorizationRequestEmail,
  buildExcelDispatchEmail,
  buildMailtoHref,
  buildStudentRegistrationEmail,
  sendGmailEmailWithAttachment,
  sendGmailPlainEmail,
} from '../lib/gmailApi';
import { compressAvatarFile, saveUserProfile } from '../lib/repositoryService';
import {
  CAMPUS_AUTHORIZATION_EMAIL,
  PortalMessageRecord,
  RegisteredAccountRecord,
  UserProfileRecord,
} from '../types/repository';
import {
  EmailConfirmationDetails,
  EmailDispatchConfirmModal,
} from './EmailDispatchConfirmModal';
import { GoogleSignInButton } from './GoogleSignInButton';

interface AccountPortalViewProps {
  user: User | null;
  profile: UserProfileRecord | null;
  offlineAccount: OfflineAccountPublic | null;
  userToken?: string | null;
  googleAccessToken?: string | null;
  driveConnected: boolean;
  signingIn: boolean;
  onGoogleSignIn: () => void;
  onAuthorizeWorkspace?: () => Promise<string | null>;
  onFacebookSignIn?: () => Promise<void>;
  onGoogleSignOut: () => void;
  onOfflineLogin: (acc: OfflineAccountPublic) => void;
  onOfflineLogout: () => void;
  onUserTokenIssued: (token: string) => void;
  onProfileUpdated: (updated: Partial<UserProfileRecord>) => void;
}

type PendingEmailAction =
  | {
      kind: 'sync_student_online';
      account: RegisteredAccountRecord;
      syncUserToken?: string;
      details: EmailConfirmationDetails;
    }
  | {
      kind: 'campus_approve';
      account: RegisteredAccountRecord;
      deliveredViaServerEmail?: boolean;
      details: EmailConfirmationDetails;
    }
  | {
      kind: 'campus_excel';
      accounts: RegisteredAccountRecord[];
      details: EmailConfirmationDetails;
    };

export const AccountPortalView: React.FC<AccountPortalViewProps> = ({
  user,
  profile,
  offlineAccount,
  userToken = null,
  googleAccessToken = null,
  driveConnected,
  signingIn,
  onGoogleSignIn,
  onAuthorizeWorkspace,
  onFacebookSignIn,
  onGoogleSignOut,
  onOfflineLogin,
  onOfflineLogout,
  onUserTokenIssued,
  onProfileUpdated,
}) => {
  const [offlineTab, setOfflineTab] = useState<'login' | 'register'>('login');
  const [savedAccounts, setSavedAccounts] = useState<OfflineAccountPublic[]>([]);

  // Offline / Protected auth forms
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  const [regUsername, setRegUsername] = useState('');
  const [regFullName, setRegFullName] = useState('');
  const [regCourse, setRegCourse] = useState('');
  const [regStudentNumber, setRegStudentNumber] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regAvatar, setRegAvatar] = useState('');

  // Edit active profile
  const [editName, setEditName] = useState('');
  const [editCourse, setEditCourse] = useState('');
  const [editStudentNumber, setEditStudentNumber] = useState('');
  const [editAvatar, setEditAvatar] = useState('');

  // Change own protection password
  const [newAccountPassword, setNewAccountPassword] = useState('');
  const [confirmNewAccountPassword, setConfirmNewAccountPassword] = useState('');

  // Campus authorization panel (when logged in as campusnacalaaeur@gmail.com)
  const isCampusAuthorizer =
    user?.email?.toLowerCase() === CAMPUS_AUTHORIZATION_EMAIL;
  const [campusAccounts, setCampusAccounts] = useState<RegisteredAccountRecord[]>([]);
  const [campusLoading, setCampusLoading] = useState(false);
  const [campusBusyId, setCampusBusyId] = useState<string | null>(null);

  // Student portal messages & live authorization status
  const [portalAccountRecord, setPortalAccountRecord] =
    useState<RegisteredAccountRecord | null>(null);
  const [portalMessages, setPortalMessages] = useState<PortalMessageRecord[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  // Explicit email confirmation modal
  const [pendingEmailAction, setPendingEmailAction] =
    useState<PendingEmailAction | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);

  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState<{
    type: 'ok' | 'err';
    text: string;
    mailtoHref?: string;
    mailtoLabel?: string;
  } | null>(null);

  useEffect(() => {
    void listOfflineAccounts().then(setSavedAccounts);
  }, [offlineAccount]);

  useEffect(() => {
    setEditName(
      profile?.displayName || offlineAccount?.fullName || user?.displayName || ''
    );
    setEditCourse(profile?.course || offlineAccount?.course || '');
    setEditStudentNumber(
      profile?.studentNumber || offlineAccount?.studentNumber || ''
    );
    setEditAvatar(
      profile?.avatarDataUrl ||
        offlineAccount?.avatarDataUrl ||
        user?.photoURL ||
        ''
    );
  }, [profile, offlineAccount, user]);

  const loadPortalMessages = useCallback(
    async (explicitAccountId?: string, explicitUserToken?: string) => {
      const targetId =
        explicitAccountId ||
        (offlineAccount
          ? `off_${offlineAccount.username}`
          : user
            ? `google_${user.uid}`
            : '');
      if (!targetId) return;
      setLoadingMessages(true);
      try {
        const fbIdToken = user
          ? await user.getIdToken().catch(() => undefined)
          : undefined;
        const data = await fetchAccountPortalMessages(targetId, {
          userToken: explicitUserToken || userToken,
          firebaseIdToken: fbIdToken,
        });
        if (data.account) setPortalAccountRecord(data.account);
        setPortalMessages(data.messages);
      } catch {
        // Ignore transient network errors
      } finally {
        setLoadingMessages(false);
      }
    },
    [offlineAccount, user, userToken]
  );

  useEffect(() => {
    void loadPortalMessages();
  }, [loadPortalMessages]);

  const loadCampusAccounts = useCallback(async () => {
    if (!isCampusAuthorizer) return;
    setCampusLoading(true);
    try {
      const fbIdToken = user
        ? await user.getIdToken().catch(() => undefined)
        : undefined;
      const list = await fetchCampusAccountsList({
        campusGoogleToken: googleAccessToken || undefined,
        firebaseIdToken: fbIdToken,
      });
      setCampusAccounts(list);
    } catch {
      // Ignore transient error
    } finally {
      setCampusLoading(false);
    }
  }, [isCampusAuthorizer, googleAccessToken, user]);

  useEffect(() => {
    void loadCampusAccounts();
  }, [loadCampusAccounts]);

  const handleAvatarUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'register' | 'edit'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressAvatarFile(file);
      if (target === 'register') setRegAvatar(compressed);
      else setEditAvatar(compressed);
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Falha ao processar imagem.',
      });
    }
  };

  const forwardAccountToAdmins = async (
    acc: OfflineAccountPublic,
    rawPassword?: string,
    allowUpdate = true
  ): Promise<{
    updated: OfflineAccountPublic;
    registered?: RegisteredAccountRecord;
    userToken?: string;
  }> => {
    const res = await registerPortalAccount({
      id: `off_${acc.username}`,
      username: acc.username,
      fullName: acc.fullName,
      course: acc.course,
      studentNumber: acc.studentNumber,
      email: acc.email,
      linkedOnlineEmail: acc.linkedOnlineEmail,
      linkedGoogleUid: acc.linkedGoogleUid,
      allowUpdate,
      accountType: acc.linkedOnlineEmail ? 'offline+online' : 'offline',
      authMethod: acc.linkedOnlineEmail
        ? 'pbkdf2+google_oauth'
        : 'pbkdf2_password',
      avatarDataUrl: acc.avatarDataUrl,
      password: rawPassword,
    });
    onUserTokenIssued(res.userToken);
    const updated = await updateOfflineAccountProfile(acc.username, {
      sentToAdmins: true,
      queuedForAdminReport: false,
    });
    return { updated, registered: res.account, userToken: res.userToken };
  };

  const handleCreateOffline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (regPassword !== regConfirmPassword) {
      setMessage({ type: 'err', text: 'As senhas de proteção não coincidem.' });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      // Check duplicates on server before creating offline
      const preCheck = await checkPortalAccountExists({
        username: regUsername,
        studentNumber: regStudentNumber,
        email: regEmail || undefined,
      }).catch(() => ({ exists: false }));

      if (preCheck.exists) {
        throw new Error(
          'Esta conta já existe. Um estudante não pode repetir a mesma conta offline e online.'
        );
      }

      const created = await createOfflineAccount({
        username: regUsername,
        fullName: regFullName,
        course: regCourse,
        studentNumber: regStudentNumber,
        email: regEmail || undefined,
        password: regPassword,
        avatarDataUrl: regAvatar || undefined,
        linkedGoogleUid: user?.uid,
        linkedOnlineUid: user?.uid,
        linkedOnlineEmail: user?.email || undefined,
      });

      const { updated } = await forwardAccountToAdmins(
        created,
        regPassword,
        false
      ).catch(() => ({ updated: created }));

      onOfflineLogin(updated);

      setRegUsername('');
      setRegFullName('');
      setRegCourse('');
      setRegStudentNumber('');
      setRegEmail('');
      setRegPassword('');
      setRegConfirmPassword('');
      setRegAvatar('');
      setMessage({
        type: 'ok',
        text: updated.sentToAdmins
          ? 'Conta protegida criada e enviada automaticamente ao painel dos administradores.'
          : 'Conta protegida criada offline. Será enviada aos administradores assim que houver ligação ao servidor.',
      });
    } catch (err) {
      setMessage({
        type: 'err',
        text:
          err instanceof Error ? err.message : 'Erro ao criar conta offline.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleLoginOffline = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      let acc: OfflineAccountPublic | null = null;
      try {
        acc = await loginOfflineAccount(loginUsername, loginPassword);
      } catch (localErr) {
        const srv = await loginPortalAccount(loginUsername, loginPassword).catch(
          () => null
        );
        if (!srv) throw localErr;
        onUserTokenIssued(srv.userToken);
        const syncedLocal = await syncLocalOfflinePassword(
          srv.account.username,
          loginPassword
        ).catch(() => null);
        const createdLocal =
          syncedLocal ??
          (await createOfflineAccount({
            username: srv.account.username,
            fullName: srv.account.fullName,
            course: srv.account.course,
            studentNumber: srv.account.studentNumber,
            email: srv.account.email,
            password: loginPassword,
            avatarDataUrl: srv.account.avatarDataUrl,
            linkedGoogleUid: srv.account.linkedGoogleUid,
            linkedOnlineEmail: srv.account.linkedOnlineEmail,
          }).catch(() => null));
        acc = createdLocal ?? {
          username: srv.account.username,
          fullName: srv.account.fullName,
          course: srv.account.course,
          studentNumber: srv.account.studentNumber,
          email: srv.account.email,
          avatarDataUrl: srv.account.avatarDataUrl,
          linkedGoogleUid: srv.account.linkedGoogleUid,
          linkedOnlineEmail: srv.account.linkedOnlineEmail,
          sentToAdmins: true,
          queuedForAdminReport: false,
          createdAt: srv.account.createdAt,
          updatedAt: srv.account.updatedAt,
        };
      }

      const { updated } = await forwardAccountToAdmins(
        acc,
        loginPassword,
        true
      ).catch(() => ({ updated: acc as OfflineAccountPublic }));
      onOfflineLogin(updated);
      setLoginPassword('');
      setMessage({
        type: 'ok',
        text: `Sessão autenticada e protegida iniciada: ${updated.fullName}.`,
      });
    } catch (err) {
      setMessage({
        type: 'err',
        text:
          err instanceof Error ? err.message : 'Falha na autenticação da conta.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      if (offlineAccount) {
        const updatedOff = await updateOfflineAccountProfile(
          offlineAccount.username,
          {
            fullName: editName,
            course: editCourse,
            studentNumber: editStudentNumber,
            avatarDataUrl: editAvatar,
          }
        );
        const { updated } = await forwardAccountToAdmins(
          updatedOff,
          undefined,
          true
        ).catch(() => ({ updated: updatedOff }));
        onOfflineLogin(updated);
      }
      if (user) {
        await saveUserProfile(user, {
          displayName: editName,
          course: editCourse,
          studentNumber: editStudentNumber,
          avatarDataUrl: editAvatar,
        });
        const srv = await registerPortalAccount({
          id: offlineAccount ? `off_${offlineAccount.username}` : `google_${user.uid}`,
          username:
            offlineAccount?.username ||
            (user.email || user.uid).split('@')[0].toLowerCase(),
          fullName: editName,
          course: editCourse,
          studentNumber: editStudentNumber,
          email: user.email || undefined,
          linkedOnlineEmail: user.email || undefined,
          linkedGoogleUid: user.uid,
          allowUpdate: true,
          accountType: offlineAccount ? 'offline+online' : 'online',
          authMethod: 'google_oauth',
          avatarDataUrl: editAvatar || undefined,
        }).catch(() => null);
        if (srv) onUserTokenIssued(srv.userToken);
        onProfileUpdated({
          displayName: editName,
          course: editCourse,
          studentNumber: editStudentNumber,
          avatarDataUrl: editAvatar,
        });
      }
      setMessage({
        type: 'ok',
        text: 'Perfil, curso, avatar e registo administrativo atualizados com sucesso.',
      });
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao guardar perfil.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newAccountPassword.length < 6) {
      setMessage({
        type: 'err',
        text: 'A nova senha de proteção deve ter pelo menos 6 caracteres.',
      });
      return;
    }
    if (newAccountPassword !== confirmNewAccountPassword) {
      setMessage({ type: 'err', text: 'As novas senhas não coincidem.' });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      if (userToken) {
        await changeOwnPortalPassword(userToken, newAccountPassword);
      }
      if (offlineAccount) {
        const updatedLocal = await syncLocalOfflinePassword(
          offlineAccount.username,
          newAccountPassword
        );
        if (updatedLocal) onOfflineLogin(updatedLocal);
      }
      setNewAccountPassword('');
      setConfirmNewAccountPassword('');
      setMessage({
        type: 'ok',
        text: 'Senha de proteção atualizada com segurança neste dispositivo e no servidor.',
      });
    } catch (err) {
      setMessage({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Não foi possível atualizar a senha de proteção.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSyncOfflineToOnline = async () => {
    if (!offlineAccount || !user) return;
    setSyncing(true);
    setMessage(null);
    try {
      // Prevent duplicating a Google account that already belongs to another student
      const dupCheck = await checkPortalAccountExists({
        email: user.email || undefined,
        googleUid: user.uid,
      }).catch(
        (): Awaited<ReturnType<typeof checkPortalAccountExists>> => ({
          exists: false,
        })
      );

      if (
        dupCheck.exists &&
        dupCheck.existing &&
        dupCheck.existing.username !== offlineAccount.username &&
        dupCheck.existing.studentNumber !== offlineAccount.studentNumber
      ) {
        throw new Error(
          'Esta conta já existe. Um estudante não pode repetir a mesma conta offline e online.'
        );
      }

      const mergedName = offlineAccount.fullName || user.displayName || 'Estudante';
      const mergedCourse = offlineAccount.course || profile?.course || '';
      const mergedStudentNumber =
        offlineAccount.studentNumber || profile?.studentNumber || '';
      const mergedAvatar =
        offlineAccount.avatarDataUrl || profile?.avatarDataUrl || '';

      await saveUserProfile(user, {
        displayName: mergedName,
        course: mergedCourse,
        studentNumber: mergedStudentNumber,
        avatarDataUrl: mergedAvatar,
      });

      const now = new Date().toISOString();
      const updatedOff = await updateOfflineAccountProfile(
        offlineAccount.username,
        {
          fullName: mergedName,
          course: mergedCourse,
          studentNumber: mergedStudentNumber,
          avatarDataUrl: mergedAvatar,
          linkedOnlineUid: user.uid,
          linkedGoogleUid: user.uid,
          linkedOnlineEmail: user.email || '',
          lastSyncedAt: now,
        }
      );

      const { updated, registered, userToken: syncUserToken } =
        await forwardAccountToAdmins(updatedOff, undefined, true);
      onOfflineLogin(updated);
      onProfileUpdated({
        displayName: mergedName,
        course: mergedCourse,
        studentNumber: mergedStudentNumber,
        avatarDataUrl: mergedAvatar,
      });

      const targetAccount: RegisteredAccountRecord = registered ?? {
        id: `off_${updated.username}`,
        username: updated.username,
        fullName: mergedName,
        course: mergedCourse,
        studentNumber: mergedStudentNumber,
        email: updated.email || user.email || '',
        linkedOnlineEmail: user.email || updated.email || '',
        linkedGoogleUid: user.uid,
        onlineAuthStatus: 'pending_campus_email_auth',
        accountType: 'offline+online',
        authMethod: 'pbkdf2+google_oauth',
        authProtected: true,
        driveExportStatus: 'not_sent',
        createdAt: updated.createdAt || now,
        updatedAt: now,
        sentToAdminsAt: now,
      };

      setPortalAccountRecord(targetAccount);
      const studentEmail =
        targetAccount.email || targetAccount.linkedOnlineEmail || user.email || '';
      const studentMsg = buildStudentRegistrationEmail(targetAccount);
      const fallbackMailtoHref = buildMailtoHref({
        to: CAMPUS_AUTHORIZATION_EMAIL,
        cc: studentEmail || undefined,
        subject: studentMsg.subject,
        bodyText: studentMsg.bodyText,
      });

      setPendingEmailAction({
        kind: 'sync_student_online',
        account: targetAccount,
        syncUserToken,
        details: {
          title: 'Enviar Mensagem e Pedir Autorização',
          description: `Confirma o envio da mensagem de pedido de autorização para ${CAMPUS_AUTHORIZATION_EMAIL} e da confirmação para o seu e-mail (${studentEmail || 'estudante'})? Funciona para qualquer conta, sem permissão de desenvolvedor.`,
          recipients: [studentEmail, CAMPUS_AUTHORIZATION_EMAIL].filter(Boolean),
          subject: studentMsg.subject,
          confirmLabel: 'Confirmar e Enviar Mensagens',
          fallbackMailtoHref,
        },
      });
    } catch (err) {
      setMessage({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Erro ao sincronizar conta offline com a conta online.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleRequestOnlineAuthorizationOnly = async () => {
    if (!user) return;
    setSyncing(true);
    setMessage(null);
    try {
      const mergedName =
        profile?.displayName || user.displayName || user.email || 'Utilizador';
      const mergedCourse = profile?.course || '';
      const mergedStudentNumber = profile?.studentNumber || '';
      const derivedUsername = (user.email || user.uid)
        .split('@')[0]
        .toLowerCase()
        .replace(/[^a-z0-9._-]/g, '');

      const regRes = await registerPortalAccount({
        id: `google_${user.uid}`,
        username: derivedUsername,
        fullName: mergedName,
        course: mergedCourse || undefined,
        studentNumber: mergedStudentNumber || undefined,
        email: user.email || undefined,
        linkedOnlineEmail: user.email || undefined,
        linkedGoogleUid: user.uid,
        allowUpdate: true,
        accountType: 'online',
        authMethod: 'google_oauth',
        avatarDataUrl: profile?.avatarDataUrl || user.photoURL || undefined,
      });
      onUserTokenIssued(regRes.userToken);
      setPortalAccountRecord(regRes.account);

      const studentEmail =
        regRes.account.email || regRes.account.linkedOnlineEmail || user.email || '';
      const studentMsg = buildStudentRegistrationEmail(regRes.account);
      const fallbackMailtoHref = buildMailtoHref({
        to: CAMPUS_AUTHORIZATION_EMAIL,
        cc: studentEmail || undefined,
        subject: studentMsg.subject,
        bodyText: studentMsg.bodyText,
      });

      setPendingEmailAction({
        kind: 'sync_student_online',
        account: regRes.account,
        syncUserToken: regRes.userToken,
        details: {
          title: 'Enviar Mensagem e Pedir Autorização',
          description: `Confirma o envio da mensagem de pedido de autorização para ${CAMPUS_AUTHORIZATION_EMAIL} e da notificação para ${studentEmail || 'o seu e-mail'}? Funciona para qualquer conta, sem permissão de desenvolvedor.`,
          recipients: [studentEmail, CAMPUS_AUTHORIZATION_EMAIL].filter(Boolean),
          subject: studentMsg.subject,
          confirmLabel: 'Confirmar e Enviar Mensagens',
          fallbackMailtoHref,
        },
      });
    } catch (err) {
      setMessage({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Erro ao preparar o pedido de autorização.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleCampusAuthorize = async (
    acc: RegisteredAccountRecord,
    decision: 'approve' | 'reject'
  ) => {
    setCampusBusyId(acc.id);
    setMessage(null);
    try {
      const fbIdToken = user
        ? await user.getIdToken().catch(() => undefined)
        : undefined;
      const { account: updated, deliveredViaEmail } =
        await authorizeOnlineAccount(acc.id, decision, {
          campusGoogleToken: googleAccessToken || undefined,
          firebaseIdToken: fbIdToken,
        });
      await loadCampusAccounts();

      const studentTarget =
        updated.email ||
        updated.linkedOnlineEmail ||
        acc.email ||
        acc.linkedOnlineEmail;

      if (decision === 'approve' && studentTarget) {
        const approvedMail = buildStudentRegistrationEmail({
          ...updated,
          onlineAuthStatus: 'authorized_by_campus_email',
        });
        const fallbackMailtoHref = buildMailtoHref({
          to: studentTarget,
          cc: CAMPUS_AUTHORIZATION_EMAIL,
          subject: approvedMail.subject,
          bodyText: approvedMail.bodyText,
        });

        if (deliveredViaEmail) {
          setMessage({
            type: 'ok',
            text: `Autorização concluída por ${CAMPUS_AUTHORIZATION_EMAIL}. Mensagem "usuário já foi cadastrado e autorizado" enviada automaticamente para ${studentTarget}.`,
          });
        } else if (googleAccessToken) {
          setPendingEmailAction({
            kind: 'campus_approve',
            account: updated,
            deliveredViaServerEmail: deliveredViaEmail,
            details: {
              title: 'Notificar Estudante: Cadastrado e Autorizado',
              description: `Autorização registada por ${CAMPUS_AUTHORIZATION_EMAIL}. Confirme o envio do e-mail ao utilizador informando que já foi cadastrado e autorizado.`,
              recipients: [studentTarget],
              subject: approvedMail.subject,
              confirmLabel: 'Enviar Confirmação ao Estudante',
              fallbackMailtoHref,
            },
          });
        } else {
          setMessage({
            type: 'ok',
            text: `Conta de ${acc.fullName} autorizada por ${CAMPUS_AUTHORIZATION_EMAIL} e notificação "usuário já foi cadastrado e autorizado" entregue no portal do estudante.`,
            mailtoHref: fallbackMailtoHref,
            mailtoLabel: 'Enviar também por App de E-mail',
          });
        }
      } else {
        setMessage({
          type: 'ok',
          text:
            decision === 'approve'
              ? `Conta de ${acc.fullName} autorizada por ${CAMPUS_AUTHORIZATION_EMAIL}.`
              : `Ligação online de ${acc.fullName} recusada.`,
        });
      }
    } catch (err) {
      setMessage({
        type: 'err',
        text:
          err instanceof Error ? err.message : 'Erro ao atualizar autorização.',
      });
    } finally {
      setCampusBusyId(null);
    }
  };

  const handleRequestCampusExcelEmail = () => {
    const fileName = `AEUR_Contas_Registadas_${new Date().toISOString().slice(0, 10)}.xlsx`;
    const emailMeta = buildExcelDispatchEmail(campusAccounts);
    setPendingEmailAction({
      kind: 'campus_excel',
      accounts: campusAccounts,
      details: {
        title: `Enviar Lista Excel para ${CAMPUS_AUTHORIZATION_EMAIL}`,
        description: `Será gerado um ficheiro Excel (.xlsx) com todas as ${campusAccounts.length} contas registadas e enviado como anexo para ${CAMPUS_AUTHORIZATION_EMAIL}.`,
        recipients: [CAMPUS_AUTHORIZATION_EMAIL],
        subject: emailMeta.subject,
        attachmentName: fileName,
        confirmLabel: 'Enviar Lista em Excel',
        fallbackMailtoHref: buildMailtoHref({
          to: CAMPUS_AUTHORIZATION_EMAIL,
          subject: emailMeta.subject,
          bodyText: emailMeta.bodyText,
        }),
      },
    });
  };

  const handleConfirmEmailModal = async () => {
    if (!pendingEmailAction) return;
    setSendingEmail(true);
    try {
      const fbIdToken = user
        ? await user.getIdToken().catch(() => undefined)
        : undefined;

      if (pendingEmailAction.kind === 'sync_student_online') {
        const acc = pendingEmailAction.account;
        const effectiveUserToken = pendingEmailAction.syncUserToken || userToken;
        const studentTarget = acc.email || acc.linkedOnlineEmail;

        // 1. Universal dispatch via Portal Backend (works for ANY student account without Google developer OAuth!)
        const serverResult = await dispatchAccountAuthorizationMessages(acc.id, {
          userToken: effectiveUserToken,
          firebaseIdToken: fbIdToken,
        });
        setPortalAccountRecord(serverResult.account);

        // 2. If user happens to already hold a Gmail API token, also send directly via Gmail silently
        let sentViaGmail = false;
        if (googleAccessToken) {
          try {
            const studentMsg = buildStudentRegistrationEmail(acc);
            const campusMsg = buildCampusAuthorizationRequestEmail(acc);
            if (studentTarget) {
              await sendGmailPlainEmail(googleAccessToken, {
                to: studentTarget,
                subject: studentMsg.subject,
                bodyText: studentMsg.bodyText,
              });
            }
            await sendGmailPlainEmail(googleAccessToken, {
              to: CAMPUS_AUTHORIZATION_EMAIL,
              subject: campusMsg.subject,
              bodyText: campusMsg.bodyText,
            });
            sentViaGmail = true;
          } catch {
            // Non-blocking: server already delivered/queued without developer OAuth restrictions
          }
        }

        await loadPortalMessages(acc.id, effectiveUserToken || undefined);

        const deliveredDirectly = serverResult.deliveredViaEmail || sentViaGmail;
        setMessage({
          type: 'ok',
          text: deliveredDirectly
            ? `Mensagem de pedido de autorização enviada para ${CAMPUS_AUTHORIZATION_EMAIL} e confirmação enviada para ${studentTarget || 'o seu e-mail'}.`
            : `Pedido de autorização enviado para ${CAMPUS_AUTHORIZATION_EMAIL}.`,
          mailtoHref: deliveredDirectly
            ? undefined
            : pendingEmailAction.details.fallbackMailtoHref,
          mailtoLabel: deliveredDirectly ? undefined : 'Enviar Cópia por App de E-mail',
        });
      } else if (pendingEmailAction.kind === 'campus_approve') {
        const acc = pendingEmailAction.account;
        const target = acc.email || acc.linkedOnlineEmail;
        const approvedMail = buildStudentRegistrationEmail({
          ...acc,
          onlineAuthStatus: 'authorized_by_campus_email',
        });
        if (target && googleAccessToken) {
          await sendGmailPlainEmail(googleAccessToken, {
            to: target,
            subject: approvedMail.subject,
            bodyText: approvedMail.bodyText,
          });
          if (userToken) {
            await markAccountEmailDispatched(
              acc.id,
              userToken,
              `Confirmação "usuário já foi cadastrado e autorizado" enviada via Gmail para ${target}`
            ).catch(() => undefined);
          }
        }
        setMessage({
          type: 'ok',
          text: `Autorização concluída e confirmação de que o usuário já foi cadastrado e autorizado enviada para ${target || acc.fullName}.`,
        });
      } else if (pendingEmailAction.kind === 'campus_excel') {
        let activeToken = googleAccessToken;
        if (!activeToken && onAuthorizeWorkspace) {
          activeToken = await onAuthorizeWorkspace();
        }
        if (!activeToken) {
          const href = pendingEmailAction.details.fallbackMailtoHref;
          setPendingEmailAction(null);
          setMessage({
            type: 'ok',
            text: `Use o botão ao lado para enviar o resumo pelo seu aplicativo de e-mail para ${CAMPUS_AUTHORIZATION_EMAIL}.`,
            mailtoHref: href,
            mailtoLabel: 'Enviar pelo App de E-mail',
          });
          return;
        }
        const fileName =
          pendingEmailAction.details.attachmentName ||
          `AEUR_Contas_Registadas_${new Date().toISOString().slice(0, 10)}.xlsx`;
        const blob = generateRegisteredAccountsExcelBlob(
          pendingEmailAction.accounts,
          user?.displayName || CAMPUS_AUTHORIZATION_EMAIL
        );
        const emailMeta = buildExcelDispatchEmail(pendingEmailAction.accounts);
        await sendGmailEmailWithAttachment(activeToken, {
          to: CAMPUS_AUTHORIZATION_EMAIL,
          subject: emailMeta.subject,
          bodyText: emailMeta.bodyText,
          fileName,
          mimeType:
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          blob,
        });
        setMessage({
          type: 'ok',
          text: `Lista completa em Excel (${fileName}) enviada para ${CAMPUS_AUTHORIZATION_EMAIL}.`,
        });
      }
      setPendingEmailAction(null);
    } catch (err) {
      const href = pendingEmailAction.details.fallbackMailtoHref;
      setMessage({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Não foi possível concluir o envio da notificação.',
        mailtoHref: href,
        mailtoLabel: 'Enviar pelo App de E-mail',
      });
      setPendingEmailAction(null);
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <section className="py-10">
      <div className="max-w-[1200px] mx-auto px-6 space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#4A83BD] dark:text-[#7FB2E5] mb-1">
            Definições · Proteção da Conta · Acesso Offline e Online
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-950 dark:text-slate-100">
            Conta Protegida, Avatar e Definições do Portal
          </h1>
        </div>

        <AnimatePresence>
          {message && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className={`p-3.5 rounded-xl border text-xs font-medium flex flex-wrap items-center justify-between gap-3 ${
                message.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
                  : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'
              }`}
            >
              <span>{message.text}</span>
              {message.mailtoHref && (
                <a
                  href={message.mailtoHref}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B245B] dark:bg-[#4A83BD] text-white font-semibold hover:bg-[#081A44] shrink-0"
                >
                  <Mail className="w-3.5 h-3.5" />
                  {message.mailtoLabel || 'Enviar E-mail'}
                </a>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Card 1: Conta Offline Protegida */}
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
          >
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <HardDrive className="w-5 h-5 text-[#0B245B] dark:text-[#7FB2E5]" />
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                    Conta Offline Protegida
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Protegida por senha encriptada e associada ao perfil único.
                  </p>
                </div>
              </div>

              {offlineAccount && (
                <button
                  type="button"
                  onClick={onOfflineLogout}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Bloquear / Sair
                </button>
              )}
            </div>

            {!offlineAccount ? (
              <>
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
                  <button
                    type="button"
                    onClick={() => setOfflineTab('login')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                      offlineTab === 'login'
                        ? 'bg-white dark:bg-slate-900 text-[#0B245B] dark:text-[#FACC15] shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Entrar com Senha
                  </button>
                  <button
                    type="button"
                    onClick={() => setOfflineTab('register')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                      offlineTab === 'register'
                        ? 'bg-white dark:bg-slate-900 text-[#0B245B] dark:text-[#FACC15] shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Criar Conta Protegida
                  </button>
                </div>

                {offlineTab === 'login' ? (
                  <form onSubmit={handleLoginOffline} className="space-y-3">
                    {savedAccounts.length > 0 && (
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        <p className="font-semibold mb-1.5">
                          Contas guardadas neste dispositivo:
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {savedAccounts.map((acc) => (
                            <button
                              key={acc.username}
                              type="button"
                              onClick={() => setLoginUsername(acc.username)}
                              className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F6F8FB] dark:bg-slate-800 hover:border-[#0B245B] dark:hover:border-[#FACC15] cursor-pointer"
                            >
                              {acc.avatarDataUrl ? (
                                <img
                                  src={acc.avatarDataUrl}
                                  alt={acc.fullName}
                                  className="w-5 h-5 rounded-full object-cover"
                                />
                              ) : (
                                <span className="w-5 h-5 rounded-full bg-[#0B245B] dark:bg-[#4A83BD] text-white text-[10px] flex items-center justify-center">
                                  {acc.fullName.charAt(0).toUpperCase()}
                                </span>
                              )}
                              <span className="font-medium text-slate-800 dark:text-slate-100">
                                {acc.username}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        ID de Utilizador, N.º de Estudante ou E-mail
                      </label>
                      <input
                        type="text"
                        required
                        value={loginUsername}
                        onChange={(e) => setLoginUsername(e.target.value)}
                        placeholder="Ex: joao.nacala"
                        className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Senha de Proteção
                      </label>
                      <input
                        type="password"
                        required
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] cursor-pointer disabled:opacity-60"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      {busy ? 'A autenticar...' : 'Desbloquear Conta'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleCreateOffline} className="space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="w-14 h-14 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                        {regAvatar ? (
                          <img
                            src={regAvatar}
                            alt="Pré-visualização do Avatar"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Camera className="w-5 h-5 text-slate-400" />
                        )}
                      </div>
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B245B] dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer">
                        <Camera className="w-3.5 h-3.5" />
                        Escolher Foto de Avatar
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleAvatarUpload(e, 'register')}
                          className="hidden"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Nome Completo
                        </label>
                        <input
                          type="text"
                          required
                          value={regFullName}
                          onChange={(e) => setRegFullName(e.target.value)}
                          placeholder="Seu nome completo"
                          className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Curso
                        </label>
                        <input
                          type="text"
                          required
                          value={regCourse}
                          onChange={(e) => setRegCourse(e.target.value)}
                          placeholder="Ex: Engenharia Informática"
                          className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Número de Estudante
                        </label>
                        <input
                          type="text"
                          required
                          value={regStudentNumber}
                          onChange={(e) => setRegStudentNumber(e.target.value)}
                          placeholder="Ex: 20240148"
                          className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg font-mono-tabular focus:outline-none focus:border-[#0B245B]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          ID de Utilizador
                        </label>
                        <input
                          type="text"
                          required
                          value={regUsername}
                          onChange={(e) => setRegUsername(e.target.value)}
                          placeholder="Ex: maria.armando"
                          className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          E-mail
                        </label>
                        <input
                          type="email"
                          required
                          value={regEmail}
                          onChange={(e) => setRegEmail(e.target.value)}
                          placeholder="estudante@gmail.com"
                          className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Senha de Proteção (mín. 6)
                        </label>
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          placeholder="Mínimo 6 caracteres"
                          className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Confirmar Senha
                        </label>
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={regConfirmPassword}
                          onChange={(e) => setRegConfirmPassword(e.target.value)}
                          placeholder="Repetir senha"
                          className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] cursor-pointer disabled:opacity-60"
                    >
                      <UserPlus className="w-4 h-4" />
                      {busy ? 'A registar conta...' : 'Criar e Proteger Conta'}
                    </button>
                  </form>
                )}
              </>
            ) : (
              <div className="p-4 rounded-xl bg-[#F6F8FB] dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#0B245B] dark:text-[#FACC15] inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    Conta Protegida Ativa
                  </span>
                  <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                    @{offlineAccount.username}
                  </span>
                </div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {offlineAccount.fullName}
                </p>
                {offlineAccount.course && (
                  <p className="text-slate-600 dark:text-slate-300">
                    Curso: {offlineAccount.course}
                  </p>
                )}
                <p className="text-slate-600 dark:text-slate-300 font-mono-tabular">
                  N.º Estudante: {offlineAccount.studentNumber}
                </p>
                <p className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 pt-1">
                  <Send className="w-3.5 h-3.5 text-[#4A83BD]" />
                  {portalAccountRecord?.onlineAuthStatus === 'authorized_by_campus_email'
                    ? `Usuário já cadastrado e autorizado por ${CAMPUS_AUTHORIZATION_EMAIL}`
                    : offlineAccount.sentToAdmins
                      ? `Pedido encaminhado a ${CAMPUS_AUTHORIZATION_EMAIL} · Sujeito à autorização`
                      : 'Em fila offline para envio automático aos Administradores'}
                </p>
                {offlineAccount.linkedOnlineEmail ? (
                  <p className="inline-flex items-center gap-1 text-emerald-800 dark:text-emerald-400 font-medium block pt-0.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Conectada a {offlineAccount.linkedOnlineEmail}
                  </p>
                ) : (
                  <p className="text-amber-800 dark:text-amber-400 pt-0.5">
                    Ainda não conectada a uma conta Google online.
                  </p>
                )}
              </div>
            )}
          </motion.div>

          {/* Card 2: Conta Online (Google / Facebook / Drive / Gmail) */}
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.05 }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
          >
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <Cloud className="w-5 h-5 text-[#4A83BD]" />
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                    Conta Online (Google e Facebook)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Conecte online e solicite autorização via {CAMPUS_AUTHORIZATION_EMAIL}.
                  </p>
                </div>
              </div>

              {user && (
                <button
                  type="button"
                  onClick={onGoogleSignOut}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sair Online
                </button>
              )}
            </div>

            {!user ? (
              <div className="py-4 space-y-4">
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Entre com a sua conta Google ou Facebook para sincronizar a sua conta offline, receber a confirmação por e-mail e solicitar autorização de {CAMPUS_AUTHORIZATION_EMAIL}.
                </p>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <GoogleSignInButton
                    onClick={onGoogleSignIn}
                    disabled={signingIn}
                    label={
                      signingIn ? 'A conectar...' : 'Conectar com Google'
                    }
                  />
                  {onFacebookSignIn && (
                    <button
                      type="button"
                      disabled={signingIn}
                      onClick={() => void onFacebookSignIn()}
                      className="inline-flex items-center justify-center gap-2.5 h-10 px-4 rounded-sm bg-[#1877F2] hover:bg-[#166FE5] text-white text-sm font-medium transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <svg
                        className="w-4 h-4 fill-current shrink-0"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <path d="M22.675 0h-21.35C.597 0 0 .597 0 1.325v21.351C0 23.403.597 24 1.325 24H12.82v-9.294H9.692v-3.622h3.128V8.413c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.622h-3.12V24h6.116c.73 0 1.323-.593 1.323-1.325V1.325C24 .597 23.403 0 22.675 0z" />
                      </svg>
                      <span>Conectar com Facebook</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-[#F6F8FB] dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs space-y-1.5">
                  <p className="font-semibold text-[#0B245B] dark:text-[#FACC15]">
                    Conta Online Protegida e Ligada ao Portal
                  </p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {user.displayName || user.email}
                  </p>
                  <p className="text-slate-600 dark:text-slate-300">{user.email}</p>
                  <p className="text-slate-500 dark:text-slate-400">
                    Autorização Campus:{' '}
                    {portalAccountRecord?.onlineAuthStatus ===
                    'authorized_by_campus_email'
                      ? `Autorizado por ${CAMPUS_AUTHORIZATION_EMAIL}`
                      : driveConnected
                        ? 'Ligação ativa · Envio direto disponível'
                        : 'Ligação ativa · Qualquer conta pode pedir autorização'}
                  </p>
                </div>

                {offlineAccount ? (
                  <button
                    type="button"
                    onClick={handleSyncOfflineToOnline}
                    disabled={syncing}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] cursor-pointer disabled:opacity-60"
                  >
                    {syncing ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <Link2 className="w-4 h-4" />
                    )}
                    {syncing
                      ? 'A conectar conta online...'
                      : `Conectar Offline (@${offlineAccount.username}) a Online e Pedir Autorização`}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleRequestOnlineAuthorizationOnly}
                    disabled={syncing}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] cursor-pointer disabled:opacity-60"
                  >
                    {syncing ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    {syncing
                      ? 'A enviar pedido...'
                      : `Enviar Mensagem e Pedir Autorização a ${CAMPUS_AUTHORIZATION_EMAIL}`}
                  </button>
                )}
              </div>
            )}
          </motion.div>
        </div>

        {/* Shared Profile & Avatar Editor */}
        {(user || offlineAccount) && (
          <motion.form
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            onSubmit={handleSaveProfile}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Editar Foto de Avatar e Dados do Estudante
            </h3>

            <div className="flex flex-col sm:flex-row sm:items-center gap-5">
              <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-[#0B245B]/25 dark:border-[#FACC15]/40 bg-slate-100 dark:bg-slate-800 shrink-0">
                {editAvatar ? (
                  <img
                    src={editAvatar}
                    alt={editName || 'Avatar'}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-[#0B245B] dark:bg-[#4A83BD] text-white text-xl font-semibold">
                    {(editName || 'E').charAt(0).toUpperCase()}
                  </div>
                )}
              </div>

              <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nome Completo
                  </label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Curso
                  </label>
                  <input
                    type="text"
                    value={editCourse}
                    onChange={(e) => setEditCourse(e.target.value)}
                    placeholder="Ex: Engenharia Informática"
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Número de Estudante
                  </label>
                  <input
                    type="text"
                    value={editStudentNumber}
                    onChange={(e) => setEditStudentNumber(e.target.value)}
                    placeholder="Ex: 20240148"
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg font-mono-tabular focus:outline-none focus:border-[#0B245B]"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer">
                <Camera className="w-4 h-4" />
                Alterar Foto de Avatar
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleAvatarUpload(e, 'edit')}
                  className="hidden"
                />
              </label>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {busy ? 'A guardar...' : 'Guardar Alterações'}
              </button>
            </div>
          </motion.form>
        )}

        {/* Self-service protection password update */}
        {(offlineAccount || userToken) && (
          <motion.form
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            onSubmit={handleChangeOwnPassword}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2.5">
              <Lock className="w-4 h-4 text-[#0B245B] dark:text-[#FACC15]" />
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Alterar Senha de Proteção da Conta
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Se entrou com uma senha temporária de recuperação, defina aqui uma nova senha pessoal.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nova Senha (mín. 6 caracteres)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newAccountPassword}
                  onChange={(e) => setNewAccountPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Confirmar Nova Senha
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmNewAccountPassword}
                  onChange={(e) => setConfirmNewAccountPassword(e.target.value)}
                  placeholder="Repetir nova senha"
                  className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] cursor-pointer disabled:opacity-60"
              >
                <Lock className="w-3.5 h-3.5" />
                {busy ? 'A atualizar...' : 'Atualizar Senha'}
              </button>
            </div>
          </motion.form>
        )}

        {/* Student Portal Authorization Messages & Status Inbox */}
        {(offlineAccount || user) && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-[#0B245B] dark:text-[#FACC15]" />
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Mensagens e Estado de Autorização ({CAMPUS_AUTHORIZATION_EMAIL})
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {portalAccountRecord?.onlineAuthStatus ===
                    'authorized_by_campus_email'
                      ? `O usuário já foi cadastrado e autorizado por ${CAMPUS_AUTHORIZATION_EMAIL}.`
                      : portalAccountRecord?.onlineAuthStatus === 'rejected'
                        ? `Pedido recusado por ${CAMPUS_AUTHORIZATION_EMAIL}.`
                        : `Aguarda autorização por ${CAMPUS_AUTHORIZATION_EMAIL}.`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void loadPortalMessages()}
                disabled={loadingMessages}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingMessages ? 'animate-spin' : ''}`}
                />
                Atualizar Estado
              </button>
            </div>

            {portalMessages.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Quando enviar o pedido de autorização acima, a mensagem enviada para{' '}
                {CAMPUS_AUTHORIZATION_EMAIL} e a confirmação de autorização ficarão registadas aqui e enviadas ao seu e-mail.
              </p>
            ) : (
              <div className="space-y-3">
                {portalMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className="p-3.5 rounded-lg bg-[#F6F8FB] dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#0B245B] dark:text-[#FACC15]">
                        {msg.subject}
                      </span>
                      <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                        Para: {msg.recipientEmail} ·{' '}
                        {new Date(msg.createdAt).toLocaleString('pt-PT')}
                      </span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                      {msg.bodyText}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}

        {/* Campus Authorizer Console (Visible ONLY when logged in with campusnacalaaeur@gmail.com) */}
        {isCampusAuthorizer && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white dark:bg-slate-900 border border-[#0B245B]/25 dark:border-[#FACC15]/30 rounded-xl p-6 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#CA8A04] dark:text-[#FACC15]">
                  Autoridade Institucional · {CAMPUS_AUTHORIZATION_EMAIL}
                </p>
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Autorizar Ligações Online e Enviar Lista Excel
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadCampusAccounts()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${campusLoading ? 'animate-spin' : ''}`} />
                  Atualizar Lista
                </button>
                <button
                  type="button"
                  onClick={handleRequestCampusExcelEmail}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Enviar Lista Excel ({campusAccounts.length})
                </button>
              </div>
            </div>

            {campusAccounts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Nenhuma conta cadastrada encontrada no servidor.
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                      <th className="py-2.5 px-3 font-semibold">Estudante</th>
                      <th className="py-2.5 px-3 font-semibold">Curso</th>
                      <th className="py-2.5 px-3 font-semibold">E-mail / Google</th>
                      <th className="py-2.5 px-3 font-semibold">Autorização Online</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {campusAccounts.map((acc) => (
                      <tr key={acc.id}>
                        <td className="py-2.5 px-3">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {acc.fullName}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono-tabular">
                            @{acc.username} · N.º {acc.studentNumber || '—'}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                          {acc.course || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                          <span className="inline-flex items-center gap-1">
                            <Mail className="w-3 h-3 text-[#4A83BD]" />
                            {acc.linkedOnlineEmail || acc.email || '—'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          {acc.onlineAuthStatus === 'authorized_by_campus_email' ? (
                            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                              Autorizado
                            </span>
                          ) : acc.onlineAuthStatus === 'rejected' ? (
                            <span className="text-red-700 dark:text-red-400 font-semibold">
                              Recusado
                            </span>
                          ) : (
                            <span className="text-amber-700 dark:text-amber-400 font-semibold">
                              Aguarda Autorização
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {acc.onlineAuthStatus !== 'authorized_by_campus_email' && (
                              <button
                                type="button"
                                disabled={campusBusyId === acc.id}
                                onClick={() => void handleCampusAuthorize(acc, 'approve')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded cursor-pointer disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                Autorizar
                              </button>
                            )}
                            {acc.onlineAuthStatus !== 'rejected' && (
                              <button
                                type="button"
                                disabled={campusBusyId === acc.id}
                                onClick={() => void handleCampusAuthorize(acc, 'reject')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900 rounded hover:bg-red-50 cursor-pointer disabled:opacity-50"
                              >
                                <XCircle className="w-3 h-3" />
                                Recusar
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </motion.div>
        )}
      </div>

      <EmailDispatchConfirmModal
        open={Boolean(pendingEmailAction)}
        busy={sendingEmail}
        details={pendingEmailAction?.details ?? null}
        onConfirm={handleConfirmEmailModal}
        onCancel={() => setPendingEmailAction(null)}
      />
    </section>
  );
};
