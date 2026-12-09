import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { ArrowLeft, ExternalLink, MessageCircle } from 'lucide-react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import {
  AccessLogRecord,
  AdminSessionInfo,
  CertificateIssuanceRequest,
  CertificateRecord,
  CertificateTemplateRecord,
  DocumentPermissionRecord,
  DriveExportRequest,
  DriveFileItem,
  RegisteredAccountRecord,
  RepositoryDocRecord,
  ROOT_DRIVE_FOLDER_URL,
  StudentRecord,
  UserProfileRecord,
  WHATSAPP_COORDINATOR_NUMBER,
} from './types/repository';
import {
  checkIsAdmin,
  facebookSignIn,
  googleSignIn,
  initAuth,
  logout,
} from './lib/firebase';
import {
  DriveSubfolderMap,
  listAllRepositoryDriveFiles,
} from './lib/driveApi';
import {
  fetchServerAdminDashboard,
  fetchServerPublicPortal,
  registerPortalAccount,
} from './lib/adminApi';
import {
  cacheCertificatesOffline,
  getCachedCertificatesOffline,
  listOfflineAccounts,
  OfflineAccountPublic,
  updateOfflineAccountProfile,
} from './lib/offlineStore';
import {
  fetchUserProfile,
  logAccessEvent,
  saveUserProfile,
  subscribeAccessLogs,
  subscribeDocumentPermissions,
  subscribePublicCertificates,
  subscribeRepositoryDocs,
  subscribeStudents,
  subscribeTemplates,
} from './lib/repositoryService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ActiveSection, Header } from './components/Header';
import { CertificateVerificationHero } from './components/CertificateVerificationHero';
import { RepositoryExplorer } from './components/RepositoryExplorer';
import { WhatsAppSupportSection } from './components/WhatsAppSupportSection';
import { AboutAEURSection } from './components/AboutAEURSection';
import { AccountPortalView } from './components/AccountPortalView';
import { AdminConsole } from './components/AdminConsole';
import { ThemeAppearanceView } from './components/ThemeAppearanceView';
import { InitialAuthGate } from './components/InitialAuthGate';
import { AdminLoginGate } from './components/AdminLoginGate';
import { LeftNavigationDrawer } from './components/LeftNavigationDrawer';

function mergeById<T extends { id: string }>(primary: T[], secondary: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of secondary) map.set(item.id, item);
  for (const item of primary) map.set(item.id, item);
  return Array.from(map.values());
}

function getInitialTheme(): 'light' | 'dark' {
  if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
    return 'dark';
  }
  try {
    return localStorage.getItem('aeur_theme') === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function PortalContent() {
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [isFirebaseAdmin, setIsFirebaseAdmin] = useState(false);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [offlineAccount, setOfflineAccount] =
    useState<OfflineAccountPublic | null>(null);
  const [userToken, setUserToken] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  // Initial Gate Control: keeps user on Criar Conta form while associating Google Account
  const [gateAssociatingGoogle, setGateAssociatingGoogle] = useState(false);
  const [showInitialGateAdminLogin, setShowInitialGateAdminLogin] = useState(false);

  // Exclusive 3-Admin ID + Password Session (in-memory Bearer token)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminSession, setAdminSession] = useState<AdminSessionInfo | null>(null);

  // Click-to-reveal active menu view & left-edge slide-out drawer
  const [activeView, setActiveView] = useState<ActiveSection>('verify');
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(false);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  // Firestore & Offline/Server Data
  const [fsCerts, setFsCerts] = useState<CertificateRecord[]>([]);
  const [srvCerts, setSrvCerts] = useState<CertificateRecord[]>([]);
  const [cachedCerts, setCachedCerts] = useState<CertificateRecord[]>([]);

  const [fsDocs, setFsDocs] = useState<RepositoryDocRecord[]>([]);
  const [srvDocs, setSrvDocs] = useState<RepositoryDocRecord[]>([]);

  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [driveSubfolders, setDriveSubfolders] = useState<DriveSubfolderMap>({});
  const [driveLoading, setDriveLoading] = useState(false);

  // Admin Lists
  const [fsStudents, setFsStudents] = useState<StudentRecord[]>([]);
  const [srvStudents, setSrvStudents] = useState<StudentRecord[]>([]);
  const [templates, setTemplates] = useState<CertificateTemplateRecord[]>([]);
  const [fsPermissions, setFsPermissions] = useState<DocumentPermissionRecord[]>([]);
  const [srvPermissions, setSrvPermissions] = useState<DocumentPermissionRecord[]>([]);
  const [fsLogs, setFsLogs] = useState<AccessLogRecord[]>([]);
  const [srvLogs, setSrvLogs] = useState<AccessLogRecord[]>([]);
  const [registeredAccounts, setRegisteredAccounts] = useState<RegisteredAccountRecord[]>([]);
  const [certificateRequests, setCertificateRequests] = useState<CertificateIssuanceRequest[]>([]);
  const [driveExportRequests, setDriveExportRequests] = useState<DriveExportRequest[]>([]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('aeur_theme', theme);
    } catch {
      // Ignore storage error
    }
  }, [theme]);

  const publicCertificates = useMemo(() => {
    const merged = mergeById(fsCerts, srvCerts);
    return merged.length > 0 ? merged : cachedCerts;
  }, [fsCerts, srvCerts, cachedCerts]);

  const repositoryDocs = useMemo(
    () => mergeById(fsDocs, srvDocs),
    [fsDocs, srvDocs]
  );

  const students = useMemo(
    () => mergeById(fsStudents, srvStudents),
    [fsStudents, srvStudents]
  );

  const permissions = useMemo(
    () => mergeById(fsPermissions, srvPermissions),
    [fsPermissions, srvPermissions]
  );

  const accessLogs = useMemo(
    () => mergeById(fsLogs, srvLogs),
    [fsLogs, srvLogs]
  );

  const loadServerPublicData = useCallback(async () => {
    try {
      const data = await fetchServerPublicPortal();
      setSrvCerts(data.certificates);
      setSrvDocs(data.repositoryDocs);
      if (data.certificates.length > 0) {
        void cacheCertificatesOffline(data.certificates);
      }
    } catch {
      // Offline fallback already handled via IndexedDB cache
    }
  }, []);

  const loadServerAdminData = useCallback(async (token: string) => {
    try {
      const dash = await fetchServerAdminDashboard(token);
      setSrvCerts(dash.certificates);
      setSrvStudents(dash.students);
      setSrvDocs(dash.repositoryDocs);
      setSrvPermissions(dash.permissions);
      setSrvLogs(dash.accessLogs);
      setRegisteredAccounts(dash.registeredAccounts || []);
      setCertificateRequests(dash.certificateRequests || []);
      setDriveExportRequests(dash.driveExportRequests || []);
    } catch {
      // Ignore if expired
    }
  }, []);

  // Automatically flush any queued offline accounts to the administrators when connectivity is available
  const flushQueuedOfflineAccounts = useCallback(async () => {
    try {
      const locals = await listOfflineAccounts();
      const pending = locals.filter((a) => !a.sentToAdmins || a.queuedForAdminReport);
      for (const acc of pending) {
        try {
          await registerPortalAccount({
            id: `off_${acc.username}`,
            username: acc.username,
            fullName: acc.fullName,
            course: acc.course,
            studentNumber: acc.studentNumber,
            email: acc.email,
            linkedOnlineEmail: acc.linkedOnlineEmail,
            linkedGoogleUid: acc.linkedGoogleUid,
            allowUpdate: true,
            accountType: acc.linkedOnlineEmail ? 'offline+online' : 'offline',
            authMethod: acc.linkedOnlineEmail
              ? 'pbkdf2+google_oauth'
              : 'pbkdf2_password',
            avatarDataUrl: acc.avatarDataUrl,
          });
          await updateOfflineAccountProfile(acc.username, {
            sentToAdmins: true,
            queuedForAdminReport: false,
          });
        } catch {
          // Will retry on next online event
        }
      }
    } catch {
      // Ignore IndexedDB unavailability
    }
  }, []);

  const syncDriveRepository = useCallback(async (token: string) => {
    setDriveLoading(true);
    try {
      const { subfolders, files } = await listAllRepositoryDriveFiles(token);
      setDriveSubfolders(subfolders);
      setDriveFiles(files);
    } catch (err) {
      console.warn('Sincronização do Google Drive:', err);
    } finally {
      setDriveLoading(false);
    }
  }, []);

  useEffect(() => {
    void getCachedCertificatesOffline().then(setCachedCerts);
    void loadServerPublicData();
    void flushQueuedOfflineAccounts();

    const onOnline = () => {
      void flushQueuedOfflineAccounts();
      void loadServerPublicData();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [loadServerPublicData, flushQueuedOfflineAccounts]);

  const forwardOnlineUserToAdmins = useCallback(
    async (
      gUser: User,
      studentNumber?: string,
      avatarDataUrl?: string,
      displayName?: string,
      course?: string,
      providerLabel = 'google_oauth'
    ) => {
      try {
        const res = await registerPortalAccount({
          id: offlineAccount ? `off_${offlineAccount.username}` : `google_${gUser.uid}`,
          username:
            offlineAccount?.username ||
            (gUser.email || gUser.uid).split('@')[0].toLowerCase(),
          fullName: displayName || gUser.displayName || gUser.email || 'Utilizador',
          course: course || offlineAccount?.course,
          studentNumber: studentNumber || offlineAccount?.studentNumber || '',
          email: gUser.email || undefined,
          linkedOnlineEmail: gUser.email || undefined,
          linkedGoogleUid: gUser.uid,
          allowUpdate: true,
          accountType: offlineAccount ? 'offline+online' : 'online',
          authMethod: providerLabel,
          avatarDataUrl: avatarDataUrl || gUser.photoURL || undefined,
        });
        setUserToken(res.userToken);
      } catch {
        // Non-blocking if offline or duplicate check handled elsewhere
      }
    },
    [offlineAccount]
  );

  useEffect(() => {
    const unsubscribe = initAuth(async (nextUser, nextToken) => {
      setUser(nextUser);
      setDriveToken(nextToken);
      setAuthReady(true);

      if (nextUser) {
        const adminFlag = await checkIsAdmin(nextUser);
        setIsFirebaseAdmin(adminFlag);
        const existingProfile = await fetchUserProfile(nextUser.uid).catch(
          () => null
        );
        if (existingProfile) {
          setProfile(existingProfile);
          if (!gateAssociatingGoogle) {
            void forwardOnlineUserToAdmins(
              nextUser,
              existingProfile.studentNumber,
              existingProfile.avatarDataUrl,
              existingProfile.displayName,
              existingProfile.course
            );
          }
        } else if (nextUser.emailVerified && !gateAssociatingGoogle) {
          const fallbackName =
            nextUser.displayName || nextUser.email || 'Utilizador';
          await saveUserProfile(nextUser, {
            displayName: fallbackName,
          }).catch(() => undefined);
          setProfile({
            uid: nextUser.uid,
            displayName: fallbackName,
            email: nextUser.email || '',
          });
          void forwardOnlineUserToAdmins(
            nextUser,
            '',
            nextUser.photoURL || undefined,
            fallbackName
          );
        }
      } else {
        setIsFirebaseAdmin(false);
        setProfile(null);
        setDriveFiles([]);
        setDriveSubfolders({});
      }
    });
    return unsubscribe;
  }, [forwardOnlineUserToAdmins, gateAssociatingGoogle]);

  useEffect(() => {
    if (driveToken) {
      void syncDriveRepository(driveToken);
    }
  }, [driveToken, syncDriveRepository]);

  useEffect(() => {
    if (adminToken) {
      void loadServerAdminData(adminToken);
    }
  }, [adminToken, loadServerAdminData]);

  useEffect(() => {
    if (!authReady) return;
    const unsubCerts = subscribePublicCertificates(
      (certs) => {
        setFsCerts(certs);
        void cacheCertificatesOffline(certs);
      },
      () => undefined
    );
    const unsubDocs = subscribeRepositoryDocs(
      Boolean(user),
      isFirebaseAdmin,
      (docs) => setFsDocs(docs),
      () => undefined
    );
    return () => {
      unsubCerts();
      unsubDocs();
    };
  }, [authReady, user, isFirebaseAdmin]);

  useEffect(() => {
    if (!authReady || !user || !isFirebaseAdmin) {
      setFsStudents([]);
      setTemplates([]);
      setFsPermissions([]);
      setFsLogs([]);
      return;
    }

    const unsubStudents = subscribeStudents(setFsStudents, () => undefined);
    const unsubTemplates = subscribeTemplates(setTemplates, () => undefined);
    const unsubPerms = subscribeDocumentPermissions(
      setFsPermissions,
      () => undefined
    );
    const unsubLogs = subscribeAccessLogs(setFsLogs, () => undefined);

    return () => {
      unsubStudents();
      unsubTemplates();
      unsubPerms();
      unsubLogs();
    };
  }, [authReady, user, isFirebaseAdmin]);

  const handleGoogleSignIn = async (
    autoForward = true,
    withWorkspaceScopes = false
  ) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const { user: signedUser, accessToken } = await googleSignIn(
        withWorkspaceScopes
      );
      setUser(signedUser);
      setDriveToken(accessToken);
      const adminFlag = await checkIsAdmin(signedUser);
      setIsFirebaseAdmin(adminFlag);

      if (autoForward) {
        const existingProfile = await fetchUserProfile(signedUser.uid).catch(
          () => null
        );
        if (existingProfile) {
          setProfile(existingProfile);
          await forwardOnlineUserToAdmins(
            signedUser,
            existingProfile.studentNumber,
            existingProfile.avatarDataUrl,
            existingProfile.displayName,
            existingProfile.course
          );
        } else {
          const displayName =
            signedUser.displayName || signedUser.email || 'Utilizador';
          await saveUserProfile(signedUser, { displayName }).catch(() => undefined);
          await forwardOnlineUserToAdmins(
            signedUser,
            '',
            signedUser.photoURL || undefined,
            displayName
          );
        }

        await logAccessEvent({
          action: 'login',
          targetType: 'session',
          targetLabel: signedUser.email || signedUser.uid,
          details: 'Início de sessão Google Online',
        });
      }

      return { user: signedUser, accessToken };
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir a autenticação Google.'
      );
      throw err;
    } finally {
      setSigningIn(false);
    }
  };

  const handleGateGoogleSignIn = async (intent: 'login' | 'register' = 'login') => {
    if (intent === 'register') {
      setGateAssociatingGoogle(true);
      return handleGoogleSignIn(false, false);
    }
    setGateAssociatingGoogle(false);
    return handleGoogleSignIn(true, false);
  };

  const handleAuthorizeWorkspaceToken = async (): Promise<string | null> => {
    try {
      const { user: signedUser, accessToken } = await googleSignIn(true);
      setUser(signedUser);
      setDriveToken(accessToken);
      return accessToken;
    } catch {
      return null;
    }
  };

  const handleFacebookSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    setGateAssociatingGoogle(false);
    try {
      const { user: signedUser } = await facebookSignIn();
      setUser(signedUser);
      const adminFlag = await checkIsAdmin(signedUser);
      setIsFirebaseAdmin(adminFlag);

      const existingProfile = await fetchUserProfile(signedUser.uid).catch(
        () => null
      );
      if (existingProfile) {
        setProfile(existingProfile);
        await forwardOnlineUserToAdmins(
          signedUser,
          existingProfile.studentNumber,
          existingProfile.avatarDataUrl,
          existingProfile.displayName,
          existingProfile.course,
          'facebook_oauth'
        );
      } else {
        const displayName =
          signedUser.displayName || signedUser.email || 'Utilizador Facebook';
        await saveUserProfile(signedUser, { displayName }).catch(() => undefined);
        await forwardOnlineUserToAdmins(
          signedUser,
          '',
          signedUser.photoURL || undefined,
          displayName,
          undefined,
          'facebook_oauth'
        );
      }

      await logAccessEvent({
        action: 'login',
        targetType: 'session',
        targetLabel: signedUser.email || signedUser.uid,
        details: 'Início de sessão Facebook Online',
      });
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir a autenticação com Facebook.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setGateAssociatingGoogle(false);
    await logout();
    setUser(null);
    setDriveToken(null);
    setUserToken(null);
  };

  const handleFullLogout = async () => {
    setLeftDrawerOpen(false);
    setGateAssociatingGoogle(false);
    setShowInitialGateAdminLogin(false);
    await logout().catch(() => undefined);
    setUser(null);
    setDriveToken(null);
    setUserToken(null);
    setOfflineAccount(null);
    setAdminToken(null);
    setAdminSession(null);
    setActiveView('verify');
  };

  const mobileTabs: { id: ActiveSection; label: string }[] = [
    { id: 'verify', label: 'Verificar' },
    { id: 'repository', label: 'Repositório' },
    { id: 'account', label: 'Conta e Definições' },
    { id: 'support', label: 'Suporte' },
    { id: 'about', label: 'Sobre a AEUR' },
    { id: 'admin', label: 'Admin' },
    { id: 'theme', label: 'Tema' },
  ];

  const isAuthenticatedIntoPortal = Boolean(
    (user && !gateAssociatingGoogle) || offlineAccount || adminSession
  );
  const isProtectedUserSession = Boolean(userToken || user || offlineAccount);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F6F8FB] dark:bg-slate-950 flex flex-col items-center justify-center gap-3 p-6">
        <img
          src="/assets/aistudio/aeur_87aa4ea1.jpg"
          alt="AEUR"
          referrerPolicy="no-referrer"
          className="w-12 h-12 rounded-full object-cover border border-[#0B245B]/20 bg-white animate-pulse"
        />
        <p className="text-xs font-semibold text-[#0B245B] dark:text-[#FACC15]">
          AEUR Campus Nacala · A iniciar...
        </p>
      </div>
    );
  }

  if (!isAuthenticatedIntoPortal) {
    if (showInitialGateAdminLogin) {
      return (
        <MotionConfig reducedMotion="user">
          <div className="min-h-screen bg-[#F6F8FB] dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-8 px-4 transition-colors duration-300">
            <div className="max-w-lg mx-auto">
              <button
                type="button"
                onClick={() => setShowInitialGateAdminLogin(false)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B245B] dark:text-[#7FB2E5] hover:underline mb-2 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Voltar ao Login de Estudante
              </button>
              <AdminLoginGate
                onAuthenticated={(token, admin) => {
                  setAdminToken(token);
                  setAdminSession(admin);
                  setShowInitialGateAdminLogin(false);
                  setActiveView('admin');
                }}
              />
            </div>
          </div>
        </MotionConfig>
      );
    }

    return (
      <MotionConfig reducedMotion="user">
        {authError && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-full max-w-lg px-4">
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200 flex items-center justify-between shadow-lg">
              <span>{authError}</span>
              <button
                type="button"
                onClick={() => setAuthError(null)}
                className="font-semibold underline ml-4 cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        )}
        <InitialAuthGate
          googleUser={user}
          googleAccessToken={driveToken}
          signingIn={signingIn}
          onGoogleSignIn={handleGateGoogleSignIn}
          onAuthorizeWorkspace={handleAuthorizeWorkspaceToken}
          onFacebookSignIn={handleFacebookSignIn}
          onAuthenticatedOffline={(acc) => {
            setGateAssociatingGoogle(false);
            setOfflineAccount(acc);
            setActiveView('verify');
          }}
          onUserTokenIssued={setUserToken}
          onOpenAdminLogin={() => setShowInitialGateAdminLogin(true)}
        />
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div
        id="topo"
        data-session-protected={isProtectedUserSession ? 'true' : 'false'}
        onTouchStart={(e) => {
          const touch = e.touches[0];
          if (touch && touch.clientX <= 56) {
            swipeStartRef.current = { x: touch.clientX, y: touch.clientY };
          } else {
            swipeStartRef.current = null;
          }
        }}
        onTouchEnd={(e) => {
          const start = swipeStartRef.current;
          const touch = e.changedTouches[0];
          swipeStartRef.current = null;
          if (!start || !touch) return;
          const dx = touch.clientX - start.x;
          const dy = Math.abs(touch.clientY - start.y);
          if (dx >= 48 && dy < 70) {
            setLeftDrawerOpen(true);
          }
        }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.clientX <= 48) {
            swipeStartRef.current = { x: e.clientX, y: e.clientY };
          }
        }}
        onPointerUp={(e) => {
          if (e.pointerType !== 'mouse' || !swipeStartRef.current) return;
          const start = swipeStartRef.current;
          swipeStartRef.current = null;
          const dx = e.clientX - start.x;
          const dy = Math.abs(e.clientY - start.y);
          if (dx >= 48 && dy < 70) {
            setLeftDrawerOpen(true);
          }
        }}
        className="min-h-screen flex flex-col bg-[#F6F8FB] dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-300"
      >
        <Header
          user={user}
          profile={profile}
          offlineAccount={offlineAccount}
          adminSession={adminSession}
          activeView={activeView}
          onNavigateView={setActiveView}
          onOpenLeftDrawer={() => setLeftDrawerOpen(true)}
        />

        <LeftNavigationDrawer
          open={leftDrawerOpen}
          onClose={() => setLeftDrawerOpen(false)}
          user={user}
          profile={profile}
          offlineAccount={offlineAccount}
          adminSession={adminSession}
          activeView={activeView}
          onNavigateView={setActiveView}
          onFullLogout={() => void handleFullLogout()}
        />

        {authError && (
          <div className="max-w-[1200px] mx-auto w-full px-6 pt-4">
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200 flex items-center justify-between">
              <span>{authError}</span>
              <button
                type="button"
                onClick={() => setAuthError(null)}
                className="font-semibold underline ml-4 cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        )}

        {/* Mobile Compact Navigation Bar */}
        <div className="md:hidden border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 flex items-center justify-between gap-2 overflow-x-auto">
          {mobileTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveView(tab.id)}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                activeView === tab.id
                  ? 'bg-[#0B245B] dark:bg-[#4A83BD] text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Only the clicked menu option's information renders, with fluid transition */}
        <main className="flex-1">
          <AnimatePresence mode="wait">
            {activeView === 'verify' && (
              <motion.div
                key="view-verify"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              >
                <CertificateVerificationHero
                  publicCertificates={publicCertificates}
                  driveFiles={driveFiles}
                  driveToken={driveToken}
                  onRequestDriveLogin={() => void handleGoogleSignIn(true, true)}
                  onGoToRepository={() => setActiveView('repository')}
                />
              </motion.div>
            )}

            {activeView === 'repository' && (
              <motion.div
                key="view-repository"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              >
                <RepositoryExplorer
                  repositoryDocs={repositoryDocs}
                  publicCertificates={publicCertificates}
                  driveFiles={driveFiles}
                  driveSubfolders={driveSubfolders}
                  driveToken={driveToken}
                  driveLoading={driveLoading}
                  onSyncDrive={() => driveToken && void syncDriveRepository(driveToken)}
                  onRequestDriveLogin={() => void handleGoogleSignIn(true, true)}
                />
              </motion.div>
            )}

            {activeView === 'account' && (
              <motion.div
                key="view-account"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              >
                <AccountPortalView
                  user={user}
                  profile={profile}
                  offlineAccount={offlineAccount}
                  userToken={userToken}
                  googleAccessToken={driveToken}
                  driveConnected={Boolean(driveToken)}
                  signingIn={signingIn}
                  onGoogleSignIn={() => void handleGoogleSignIn(true, false)}
                  onAuthorizeWorkspace={handleAuthorizeWorkspaceToken}
                  onFacebookSignIn={handleFacebookSignIn}
                  onGoogleSignOut={handleGoogleSignOut}
                  onOfflineLogin={setOfflineAccount}
                  onOfflineLogout={() => {
                    setOfflineAccount(null);
                    setUserToken(null);
                  }}
                  onUserTokenIssued={setUserToken}
                  onProfileUpdated={(updated) =>
                    user &&
                    setProfile((prev) => ({
                      uid: user.uid,
                      displayName:
                        updated.displayName ?? prev?.displayName ?? user.displayName ?? '',
                      email: prev?.email ?? user.email ?? '',
                      course: updated.course ?? prev?.course,
                      studentNumber: updated.studentNumber ?? prev?.studentNumber,
                      avatarDataUrl: updated.avatarDataUrl ?? prev?.avatarDataUrl,
                    }))
                  }
                />
              </motion.div>
            )}

            {activeView === 'support' && (
              <motion.div
                key="view-support"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              >
                <WhatsAppSupportSection />
              </motion.div>
            )}

            {activeView === 'about' && (
              <motion.div
                key="view-about"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              >
                <AboutAEURSection />
              </motion.div>
            )}

            {activeView === 'admin' && (
              <motion.div
                key="view-admin"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              >
                <AdminConsole
                  user={user}
                  isFirebaseAdmin={isFirebaseAdmin}
                  adminToken={adminToken}
                  adminSession={adminSession}
                  driveToken={driveToken}
                  certificates={publicCertificates}
                  students={students}
                  repositoryDocs={repositoryDocs}
                  templates={templates}
                  permissions={permissions}
                  accessLogs={accessLogs}
                  registeredAccounts={registeredAccounts}
                  certificateRequests={certificateRequests}
                  driveExportRequests={driveExportRequests}
                  onAdminLoginSuccess={(token, admin) => {
                    setAdminToken(token);
                    setAdminSession(admin);
                  }}
                  onAdminLogout={() => {
                    setAdminToken(null);
                    setAdminSession(null);
                  }}
                  onRefreshServerData={() => {
                    void loadServerPublicData();
                    if (adminToken) void loadServerAdminData(adminToken);
                  }}
                  onSignInGoogle={() => void handleGoogleSignIn(true, true)}
                  onAuthorizeWorkspace={handleAuthorizeWorkspaceToken}
                  onDriveSync={() => driveToken && void syncDriveRepository(driveToken)}
                />
              </motion.div>
            )}

            {activeView === 'theme' && (
              <motion.div
                key="view-theme"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              >
                <ThemeAppearanceView
                  theme={theme}
                  onChangeTheme={setTheme}
                  onGoToVerify={() => setActiveView('verify')}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-6 mt-8 transition-colors duration-300">
          <div className="max-w-[1200px] mx-auto px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-3">
              <img
                src="/assets/aistudio/aeur_87aa4ea1.jpg"
                alt="AEUR"
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 bg-white"
              />
              <div>
                <p className="font-semibold text-[#0B245B] dark:text-slate-100">
                  AEUR Campus Nacala – Repositório Digital
                </p>
                <p>Associação dos Estudantes da Universidade Rovuma</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5">
              <a
                href={ROOT_DRIVE_FOLDER_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:text-[#0B245B] dark:hover:text-white transition-colors"
              >
                Google Drive Oficial
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={`https://wa.me/${WHATSAPP_COORDINATOR_NUMBER}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-emerald-800 dark:text-emerald-400 font-medium hover:underline"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp Coordenação (+258 86 143 8146)
              </a>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PortalContent />
    </ErrorBoundary>
  );
}
