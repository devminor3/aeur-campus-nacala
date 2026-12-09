import React from 'react';
import { User } from 'firebase/auth';
import {
  BookOpen,
  CheckCircle2,
  Info,
  LogOut,
  MessageCircle,
  Palette,
  ShieldCheck,
  UserCog,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { OfflineAccountPublic } from '../lib/offlineStore';
import { AdminSessionInfo, UserProfileRecord } from '../types/repository';
import { ActiveSection } from './Header';

interface LeftNavigationDrawerProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  profile: UserProfileRecord | null;
  offlineAccount: OfflineAccountPublic | null;
  adminSession: AdminSessionInfo | null;
  activeView: ActiveSection;
  onNavigateView: (view: ActiveSection) => void;
  onFullLogout: () => void;
}

export const LeftNavigationDrawer: React.FC<LeftNavigationDrawerProps> = ({
  open,
  onClose,
  user,
  profile,
  offlineAccount,
  adminSession,
  activeView,
  onNavigateView,
  onFullLogout,
}) => {
  const avatarSrc =
    profile?.avatarDataUrl || offlineAccount?.avatarDataUrl || user?.photoURL || '';
  const displayName =
    adminSession?.fullName ||
    profile?.displayName ||
    offlineAccount?.fullName ||
    user?.displayName ||
    user?.email ||
    'Estudante AEUR';
  const secondaryLabel = adminSession
    ? adminSession.cargo
    : offlineAccount?.course ||
      profile?.course ||
      user?.email ||
      (offlineAccount ? `@${offlineAccount.username}` : 'Sessão ativa');

  const menuItems: {
    id: ActiveSection;
    label: string;
    Icon: typeof CheckCircle2;
  }[] = [
    { id: 'verify', label: 'Verificar Certificados', Icon: CheckCircle2 },
    { id: 'repository', label: 'Repositório Digital', Icon: BookOpen },
    { id: 'account', label: 'Conta e Definições', Icon: UserCog },
    { id: 'support', label: 'Suporte WhatsApp', Icon: MessageCircle },
    { id: 'about', label: 'Sobre a AEUR', Icon: Info },
    {
      id: 'admin',
      label: adminSession ? 'Painel Admin' : 'Administração',
      Icon: ShieldCheck,
    },
    { id: 'theme', label: 'Tema (Claro / Escuro)', Icon: Palette },
  ];

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
          />

          {/* Slide-out Left Panel */}
          <motion.aside
            initial={{ x: -320 }}
            animate={{ x: 0 }}
            exit={{ x: -320 }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            drag="x"
            dragConstraints={{ left: -320, right: 0 }}
            dragElastic={0.05}
            onDragEnd={(_e, info) => {
              if (info.offset.x < -75 || info.velocity.x < -300) {
                onClose();
              }
            }}
            aria-label="Menu lateral esquerdo"
            className="relative z-10 w-[290px] max-w-[84vw] h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between shadow-2xl"
          >
            {/* Top Brand + User Summary */}
            <div>
              <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src="/assets/aistudio/aeur_87aa4ea1.jpg"
                    alt="AEUR"
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full object-cover border border-[#0B245B]/20 bg-white shrink-0"
                  />
                  <span className="font-display text-sm font-semibold text-[#0B245B] dark:text-slate-100 truncate">
                    AEUR Campus Nacala
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Fechar menu lateral"
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 border-b border-slate-100 dark:border-slate-800 bg-[#F6F8FB] dark:bg-slate-800/50 flex items-center gap-3">
                {avatarSrc ? (
                  <img
                    src={avatarSrc}
                    alt={displayName}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-full object-cover border border-slate-300 dark:border-slate-600 shrink-0"
                  />
                ) : (
                  <span className="w-10 h-10 rounded-full bg-[#0B245B] dark:bg-[#4A83BD] text-white text-sm font-semibold flex items-center justify-center shrink-0">
                    {displayName.charAt(0).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {displayName}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {secondaryLabel}
                  </p>
                </div>
              </div>

              {/* Navigation Options */}
              <nav className="p-3 space-y-1">
                {menuItems.map((item) => {
                  const Icon = item.Icon;
                  const active = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onNavigateView(item.id);
                        onClose();
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#0B245B] dark:bg-[#4A83BD] text-white'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-[#FACC15]' : 'text-[#4A83BD]'
                        }`}
                      />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Bottom Logout / Return to Login Action */}
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <button
                type="button"
                onClick={onFullLogout}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-white bg-red-600 hover:bg-red-700 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Sair da Conta e Voltar ao Login</span>
              </button>
              <p className="text-[10px] text-center text-slate-400 dark:text-slate-500">
                Deslize para a esquerda para fechar
              </p>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
};
