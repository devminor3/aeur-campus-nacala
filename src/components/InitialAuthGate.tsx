import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  checkPortalAccountExists,
  dispatchAccountAuthorizationMessages,
  loginPortalAccount,
  registerPortalAccount,
} from '../lib/adminApi';
import {
  buildCampusAuthorizationRequestEmail,
  buildMailtoHref,
  buildStudentRegistrationEmail,
  sendGmailPlainEmail,
} from '../lib/gmailApi';
import {
  createOfflineAccount,
  listOfflineAccounts,
  loginOfflineAccount,
  OfflineAccountPublic,
  syncLocalOfflinePassword,
  updateOfflineAccountProfile,
} from '../lib/offlineStore';
import { saveUserProfile } from '../lib/repositoryService';
import {
  CAMPUS_AUTHORIZATION_EMAIL,
  RegisteredAccountRecord,
} from '../types/repository';
import {
  EmailConfirmationDetails,
  EmailDispatchConfirmModal,
} from './EmailDispatchConfirmModal';
import { GoogleSignInButton } from './GoogleSignInButton';

interface InitialAuthGateProps {
  googleUser: User | null;
  googleAccessToken: string | null;
  signingIn: boolean;
  onGoogleSignIn: (
    intent?: 'login' | 'register'
  ) => Promise<{ user: User; accessToken: string | null } | void>;
  onAuthorizeWorkspace?: () => Promise<string | null>;
  onFacebookSignIn: () => Promise<void>;
  onAuthenticatedOffline: (acc: OfflineAccountPublic) => void;
  onUserTokenIssued: (token: string) => void;
  onOpenAdminLogin: () => void;
}

export const InitialAuthGate: React.FC<InitialAuthGateProps> = ({
  googleUser,
  googleAccessToken,
  signingIn,
  onGoogleSignIn,
  onAuthorizeWorkspace,
  onFacebookSignIn,
  onAuthenticatedOffline,
  onUserTokenIssued,
  onOpenAdminLogin,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [savedAccounts, setSavedAccounts] = useState<OfflineAccountPublic[]>([]);

  // Login form
  const [loginId, setLoginId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);

  // Create Account form (basic info + Google association)
  const [fullName, setFullName] = useState('');
  const [course, setCourse] = useState('');
  const [studentNumber, setStudentNumber] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showRegPw, setShowRegPw] = useState(false);

  const [busy, setBusy] = useState(false);
  const [duplicateAlert, setDuplicateAlert] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
    mailtoHref?: string;
    onContinuePortal?: () => void;
  } | null>(null);

  // Explicit Gmail confirmation modal state
  const [pendingEmailPayload, setPendingEmailPayload] = useState<{
    account: RegisteredAccountRecord;
    offlineAcc: OfflineAccountPublic;
    userToken: string;
    details: EmailConfirmationDetails;
  } | null>(null);
  const [sendingEmails, setSendingEmails] = useState(false);

  useEffect(() => {
    void listOfflineAccounts().then(setSavedAccounts);
  }, []);

  useEffect(() => {
    if (googleUser) {
      if (!fullName && googleUser.displayName) setFullName(googleUser.displayName);
      if (!email && googleUser.email) setEmail(googleUser.email);
      if (!username && googleUser.email) {
        setUsername(
          googleUser.email
            .split('@')[0]
            .toLowerCase()
            .replace(/[^a-z0-9._-]/g, '')
        );
      }

      // Check immediately whether this Google account already exists
      void checkPortalAccountExists({
        email: googleUser.email || undefined,
        googleUid: googleUser.uid,
      }).then((check) => {
        if (check.exists && check.existing) {
          setDuplicateAlert(
            `Esta conta já existe (${check.existing.fullName} · N.º ${check.existing.studentNumber}). Um estudante não pode repetir a mesma conta offline e online.`
          );
        } else {
          setDuplicateAlert(null);
        }
      });
    }
  }, [googleUser]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      let acc: OfflineAccountPublic | null = null;
      let issuedToken: string | null = null;

      try {
        acc = await loginOfflineAccount(loginId, loginPassword);
        const srvLogin = await loginPortalAccount(acc.username, loginPassword).catch(
          () => null
        );
        if (srvLogin) issuedToken = srvLogin.userToken;
      } catch (localErr) {
        const srv = await loginPortalAccount(loginId, loginPassword).catch(() => null);
        if (!srv) throw localErr;
        issuedToken = srv.userToken;
        const syncedLocal = await syncLocalOfflinePassword(
          srv.account.username,
          loginPassword
        ).catch(() => null);
        acc =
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
          }).catch(() => ({
            username: srv.account.username,
            fullName: srv.account.fullName,
            course: srv.account.course,
            studentNumber: srv.account.studentNumber,
            email: srv.account.email,
            avatarDataUrl: srv.account.avatarDataUrl,
            linkedGoogleUid: srv.account.linkedGoogleUid,
            linkedOnlineEmail: srv.account.linkedOnlineEmail,
            sentToAdmins: true,
            createdAt: srv.account.createdAt,
            updatedAt: srv.account.updatedAt,
          })));
      }

      if (!issuedToken && acc) {
        const synced = await registerPortalAccount({
          id: `off_${acc.username}`,
          username: acc.username,
          fullName: acc.fullName,
          course: acc.course,
          studentNumber: acc.studentNumber,
          email: acc.email,
          linkedOnlineEmail: acc.linkedOnlineEmail || googleUser?.email || undefined,
          linkedGoogleUid: acc.linkedGoogleUid || googleUser?.uid || undefined,
          allowUpdate: true,
          accountType:
            acc.linkedOnlineEmail || googleUser ? 'offline+online' : 'offline',
          authMethod: googleUser ? 'pbkdf2+google_oauth' : 'pbkdf2_password',
          avatarDataUrl: acc.avatarDataUrl,
          password: loginPassword,
        }).catch(() => null);
        if (synced) issuedToken = synced.userToken;
      }

      if (issuedToken) onUserTokenIssued(issuedToken);
      if (acc) onAuthenticatedOffline(acc);
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'ID ou senha incorretos. Verifique os seus dados.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAssociateGoogleForRegister = async () => {
    setFeedback(null);
    setDuplicateAlert(null);
    try {
      await onGoogleSignIn('register');
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Não foi possível associar a conta Google.',
      });
    }
  };

  const handleAssociateFacebookForRegister = async () => {
    setFeedback(null);
    setDuplicateAlert(null);
    try {
      await onFacebookSignIn();
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Não foi possível associar a conta Facebook.',
      });
    }
  };

  const handleCreateAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!googleUser) {
      setFeedback({
        type: 'err',
        text: 'Associe primeiro a sua conta Google ou Facebook para validar e evitar contas duplicadas (offline/online).',
      });
      return;
    }

    if (password.length < 6) {
      setFeedback({
        type: 'err',
        text: 'A senha deve ter pelo menos 6 caracteres.',
      });
      return;
    }

    if (password !== confirmPassword) {
      setFeedback({ type: 'err', text: 'As senhas não coincidem.' });
      return;
    }

    const derivedUsername = (
      username.trim() ||
      email.trim().split('@')[0] ||
      `est_${studentNumber.trim()}`
    )
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '');

    if (derivedUsername.length < 3) {
      setFeedback({
        type: 'err',
        text: 'Informe um ID de utilizador com pelo menos 3 caracteres.',
      });
      return;
    }

    setBusy(true);
    try {
      // 1. Pre-check duplicate offline + online across server
      const preCheck = await checkPortalAccountExists({
        username: derivedUsername,
        studentNumber: studentNumber.trim(),
        email: email.trim(),
        googleUid: googleUser.uid,
      });

      if (preCheck.exists) {
        const msg =
          'Esta conta já existe. Um estudante não pode repetir a mesma conta offline e online.';
        setDuplicateAlert(msg);
        throw new Error(msg);
      }

      // 2. Create protected offline record (also checks IndexedDB duplicates)
      const createdOffline = await createOfflineAccount({
        username: derivedUsername,
        fullName: fullName.trim(),
        course: course.trim(),
        studentNumber: studentNumber.trim(),
        email: email.trim(),
        password,
        avatarDataUrl: googleUser.photoURL || undefined,
        linkedGoogleUid: googleUser.uid,
        linkedOnlineUid: googleUser.uid,
        linkedOnlineEmail: googleUser.email || email.trim(),
      });

      // 3. Register in backend (marks onlineAuthStatus: 'pending_campus_email_auth')
      const res = await registerPortalAccount({
        id: `off_${createdOffline.username}`,
        username: createdOffline.username,
        fullName: createdOffline.fullName,
        course: createdOffline.course,
        studentNumber: createdOffline.studentNumber,
        email: createdOffline.email,
        linkedOnlineEmail: googleUser.email || createdOffline.email,
        linkedGoogleUid: googleUser.uid,
        accountType: 'offline+online',
        authMethod: googleUser.providerData?.some((p) => p.providerId === 'facebook.com')
          ? 'pbkdf2+facebook_oauth'
          : 'pbkdf2+google_oauth',
        avatarDataUrl: createdOffline.avatarDataUrl,
        password,
      });

      const updatedOffline = await updateOfflineAccountProfile(
        createdOffline.username,
        {
          sentToAdmins: true,
          queuedForAdminReport: false,
          linkedOnlineUid: googleUser.uid,
          linkedGoogleUid: googleUser.uid,
          linkedOnlineEmail: googleUser.email || createdOffline.email,
          lastSyncedAt: new Date().toISOString(),
        }
      );

      // 4. Save Firestore user profile cleanly
      await saveUserProfile(googleUser, {
        displayName: fullName.trim(),
        course: course.trim(),
        studentNumber: studentNumber.trim(),
        avatarDataUrl: googleUser.photoURL || undefined,
      }).catch(() => undefined);

      // 5. Prompt explicit confirmation before sending notifications (works for ANY account!)
      const studentEmailTarget = email.trim() || googleUser.email || '';
      const studentMsg = buildStudentRegistrationEmail(res.account);
      const fallbackMailtoHref = buildMailtoHref({
        to: CAMPUS_AUTHORIZATION_EMAIL,
        cc: studentEmailTarget || undefined,
        subject: studentMsg.subject,
        bodyText: studentMsg.bodyText,
      });
      setPendingEmailPayload({
        account: res.account,
        offlineAcc: updatedOffline,
        userToken: res.userToken,
        details: {
          title: 'Enviar Registo e Pedido de Autorização',
          description: `Confirma o envio da mensagem para ${studentEmailTarget || 'o seu endereço'} confirmando o cadastro e do pedido de autorização para ${CAMPUS_AUTHORIZATION_EMAIL}? Funciona com qualquer conta.`,
          recipients: [studentEmailTarget, CAMPUS_AUTHORIZATION_EMAIL].filter(
            Boolean
          ),
          subject: studentMsg.subject,
          confirmLabel: 'Confirmar e Enviar Mensagens',
          fallbackMailtoHref,
        },
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Erro ao criar conta. Verifique os dados informados.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmSendRegistrationEmails = async () => {
    if (!pendingEmailPayload) return;
    setSendingEmails(true);
    const { account, offlineAcc, userToken, details } = pendingEmailPayload;
    try {
      const fbIdToken = googleUser
        ? await googleUser.getIdToken().catch(() => undefined)
        : undefined;

      // Universal backend dispatch: accepts ANY account without developer OAuth restrictions
      await dispatchAccountAuthorizationMessages(account.id, {
        userToken,
        firebaseIdToken: fbIdToken,
      });

      // Bonus direct Gmail send only if Workspace token already exists
      if (googleAccessToken) {
        try {
          const studentMsg = buildStudentRegistrationEmail(account);
          const campusMsg = buildCampusAuthorizationRequestEmail(account);
          const studentEmail = account.email || account.linkedOnlineEmail;
          if (studentEmail) {
            await sendGmailPlainEmail(googleAccessToken, {
              to: studentEmail,
              subject: studentMsg.subject,
              bodyText: studentMsg.bodyText,
            });
          }
          await sendGmailPlainEmail(googleAccessToken, {
            to: CAMPUS_AUTHORIZATION_EMAIL,
            subject: campusMsg.subject,
            bodyText: campusMsg.bodyText,
          });
        } catch {
          // Non-blocking fallback
        }
      }

      setPendingEmailPayload(null);
      onUserTokenIssued(userToken);
      onAuthenticatedOffline(offlineAcc);
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Registo concluído, mas não foi possível concluir o envio das notificações.',
        mailtoHref: details.fallbackMailtoHref,
        onContinuePortal: () => {
          onUserTokenIssued(userToken);
          onAuthenticatedOffline(offlineAcc);
        },
      });
      setPendingEmailPayload(null);
    } finally {
      setSendingEmails(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8FB] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center py-8 px-4 sm:px-6 transition-colors duration-300">
      <div className="w-full max-w-[1060px] grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        {/* Left Institutional Column (Campus Photo + Scrim + Emblem) */}
        <div className="lg:col-span-5 relative min-h-[260px] lg:min-h-[600px] flex flex-col justify-between p-7 text-white overflow-hidden">
          <img
            src="/assets/aistudio/Picsart_26-10-21_11-53-02-482_4f92682f.jpg"
            alt="Campus da Universidade Rovuma em Nacala"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B245B]/95 via-[#0B245B]/75 to-[#0B245B]/55" />

          <div className="relative z-10 flex items-center gap-3">
            <img
              src="/assets/aistudio/aeur_87aa4ea1.jpg"
              alt="Emblema da AEUR"
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-full object-cover border-2 border-[#FACC15]/70 bg-white shrink-0"
            />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-[#FACC15]">
                Universidade Rovuma · Nacala
              </p>
              <h2 className="font-display text-lg font-semibold leading-tight">
                AEUR Campus Nacala
              </h2>
            </div>
          </div>
        </div>

        {/* Right Interactive Auth Panel */}
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between space-y-6">
          <div className="space-y-5">
            {/* Mode Switcher */}
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setFeedback(null);
                  }}
                  className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    mode === 'login'
                      ? 'bg-white dark:bg-slate-900 text-[#0B245B] dark:text-[#FACC15] shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Entrar (ID e Senha)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setFeedback(null);
                  }}
                  className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    mode === 'register'
                      ? 'bg-white dark:bg-slate-900 text-[#0B245B] dark:text-[#FACC15] shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Criar Conta
                </button>
              </div>

              <button
                type="button"
                onClick={onOpenAdminLogin}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B245B] dark:text-[#7FB2E5] hover:underline cursor-pointer whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Administração
              </button>
            </div>

            <AnimatePresence>
              {feedback && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className={`p-3 rounded-lg border text-xs font-medium space-y-2 ${
                    feedback.type === 'ok'
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
                      : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'
                  }`}
                >
                  <p>{feedback.text}</p>
                  {(feedback.mailtoHref || feedback.onContinuePortal) && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {feedback.mailtoHref && (
                        <a
                          href={feedback.mailtoHref}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B245B] dark:bg-[#4A83BD] text-white font-semibold hover:bg-[#081A44]"
                        >
                          <Mail className="w-3.5 h-3.5" />
                          Enviar E-mail Agora
                        </a>
                      )}
                      {feedback.onContinuePortal && (
                        <button
                          type="button"
                          onClick={feedback.onContinuePortal}
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
                        >
                          Entrar no Portal
                        </button>
                      )}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {mode === 'login' ? (
              <div className="space-y-5">
                {savedAccounts.length > 0 && (
                  <div className="text-xs">
                    <p className="font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                      Contas guardadas neste dispositivo:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {savedAccounts.map((acc) => (
                        <button
                          key={acc.username}
                          type="button"
                          onClick={() => setLoginId(acc.username)}
                          className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F6F8FB] dark:bg-slate-800 hover:border-[#0B245B] dark:hover:border-[#FACC15] cursor-pointer"
                        >
                          <span className="w-5 h-5 rounded-full bg-[#0B245B] dark:bg-[#4A83BD] text-white text-[10px] font-semibold flex items-center justify-center">
                            {acc.fullName.charAt(0).toUpperCase()}
                          </span>
                          <span className="font-medium text-slate-800 dark:text-slate-100">
                            {acc.username}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      ID de Utilizador, N.º de Estudante ou E-mail
                    </label>
                    <div className="relative flex items-center">
                      <UserCheck className="w-4 h-4 text-slate-400 ml-3 absolute" />
                      <input
                        type="text"
                        required
                        value={loginId}
                        onChange={(e) => setLoginId(e.target.value)}
                        placeholder="Ex: 20240148 ou maria.armando"
                        className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B] dark:focus:border-[#FACC15]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Senha
                    </label>
                    <div className="relative flex items-center">
                      <Lock className="w-4 h-4 text-slate-400 ml-3 absolute" />
                      <input
                        type={showLoginPw ? 'text' : 'password'}
                        required
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B] dark:focus:border-[#FACC15]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPw((prev) => !prev)}
                        className="absolute right-2.5 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                        aria-label={showLoginPw ? 'Ocultar senha' : 'Mostrar senha'}
                      >
                        {showLoginPw ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <motion.button
                    type="submit"
                    disabled={busy}
                    whileTap={{ scale: 0.99 }}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Lock className="w-4 h-4" />
                    {busy ? 'A entrar...' : 'Entrar no Portal'}
                  </motion.button>
                </form>

                <div className="relative flex items-center py-1">
                  <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
                  <span className="px-3 text-xs text-slate-500 dark:text-slate-400">
                    ou conectar com conta online
                  </span>
                  <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <GoogleSignInButton
                    onClick={() => void onGoogleSignIn('login')}
                    disabled={signingIn}
                    label={signingIn ? 'A conectar...' : 'Conectar com Google'}
                  />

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
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreateAccountSubmit} className="space-y-4">
                {/* Step 1: Mandatory Google Account Association */}
                <div className="p-3.5 rounded-xl bg-[#F6F8FB] dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div>
                      <p className="text-xs font-semibold text-[#0B245B] dark:text-[#FACC15]">
                        1. Associação obrigatória à Conta Google ou Facebook
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        Garante vínculo único para evitar contas repetidas offline e online.
                      </p>
                    </div>
                    {!googleUser ? (
                      <div className="flex flex-col sm:flex-row items-stretch gap-2">
                        <GoogleSignInButton
                          onClick={() => void handleAssociateGoogleForRegister()}
                          disabled={signingIn}
                          label="Associar Conta Google"
                        />
                        <button
                          type="button"
                          disabled={signingIn}
                          onClick={() => void handleAssociateFacebookForRegister()}
                          className="inline-flex items-center justify-center gap-2.5 h-10 px-4 rounded-sm bg-[#1877F2] hover:bg-[#166FE5] text-white text-sm font-medium transition-colors cursor-pointer disabled:opacity-60"
                        >
                          <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M22.675 0h-21.35C.597 0 0 .597 0 1.325v21.351C0 23.403.597 24 1.325 24H12.82v-9.294H9.692v-3.622h3.128V8.413c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.622h-3.12V24h6.116c.73 0 1.323-.593 1.323-1.325V1.325C24 .597 23.403 0 22.675 0z" />
                          </svg>
                          <span>Associar Facebook</span>
                        </button>
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        {googleUser.email || googleUser.displayName || 'Conta associada'}
                      </span>
                    )}
                  </div>

                  {duplicateAlert && (
                    <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">{duplicateAlert}</p>
                        <button
                          type="button"
                          onClick={() => setMode('login')}
                          className="underline font-semibold mt-1 cursor-pointer"
                        >
                          Ir para Entrar com a conta existente
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Step 2: Basic Student Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Nome Completo
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Nome completo do estudante"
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
                      value={course}
                      onChange={(e) => setCourse(e.target.value)}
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
                      value={studentNumber}
                      onChange={(e) => setStudentNumber(e.target.value)}
                      placeholder="Ex: 20240148"
                      className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg font-mono-tabular focus:outline-none focus:border-[#0B245B]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      E-mail
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="estudante@gmail.com"
                      className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      ID de Utilizador
                    </label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Ex: maria.armando"
                      className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Senha (mín. 6 caracteres)
                    </label>
                    <div className="relative flex items-center">
                      <input
                        type={showRegPw ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full pl-3 pr-9 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPw((prev) => !prev)}
                        className="absolute right-2.5 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                        aria-label={showRegPw ? 'Ocultar senha' : 'Mostrar senha'}
                      >
                        {showRegPw ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Confirmar Senha
                    </label>
                    <input
                      type={showRegPw ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repetir senha"
                      className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-[#4A83BD] shrink-0" />
                    Autorização online enviada para {CAMPUS_AUTHORIZATION_EMAIL}.
                  </p>
                  <motion.button
                    type="submit"
                    disabled={busy || Boolean(duplicateAlert)}
                    whileTap={{ scale: 0.99 }}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <UserPlus className="w-4 h-4" />
                    {busy ? 'A criar conta...' : 'Criar Conta e Associar'}
                  </motion.button>
                </div>
              </form>
            )}
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 pt-3">
            Associação dos Estudantes da Universidade Rovuma · Campus de Nacala
          </p>
        </div>
      </div>

      <EmailDispatchConfirmModal
        open={Boolean(pendingEmailPayload)}
        busy={sendingEmails}
        details={pendingEmailPayload?.details ?? null}
        onConfirm={handleConfirmSendRegistrationEmails}
        onCancel={() => {
          if (pendingEmailPayload) {
            onUserTokenIssued(pendingEmailPayload.userToken);
            onAuthenticatedOffline(pendingEmailPayload.offlineAcc);
          }
          setPendingEmailPayload(null);
        }}
      />
    </div>
  );
};
