import React from 'react';
import { User } from 'firebase/auth';
import { Menu } from 'lucide-react';
import { motion } from 'motion/react';
import { OfflineAccountPublic } from '../lib/offlineStore';
import { AdminSessionInfo, UserProfileRecord } from '../types/repository';

export type ActiveSection =
  | 'verify'
  | 'repository'
  | 'account'
  | 'support'
  | 'about'
  | 'admin'
  | 'theme';

interface HeaderProps {
  user: User | null;
  profile: UserProfileRecord | null;
  offlineAccount: OfflineAccountPublic | null;
  adminSession: AdminSessionInfo | null;
  activeView: ActiveSection;
  onNavigateView: (view: ActiveSection) => void;
  onOpenLeftDrawer: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  user,
  profile,
  offlineAccount,
  adminSession,
  activeView,
  onNavigateView,
  onOpenLeftDrawer,
}) => {
  const avatarSrc =
    profile?.avatarDataUrl || offlineAccount?.avatarDataUrl || user?.photoURL || '';
  const displayName =
    profile?.displayName ||
    offlineAccount?.fullName ||
    user?.displayName ||
    'Minha Conta';

  const navItems: { id: ActiveSection; label: string }[] = [
    { id: 'verify', label: 'Verificar' },
    { id: 'repository', label: 'Repositório' },
    { id: 'account', label: 'Conta e Definições' },
    { id: 'support', label: 'Suporte' },
    { id: 'about', label: 'Sobre a AEUR' },
    { id: 'admin', label: adminSession ? 'Painel Admin' : 'Administração' },
    { id: 'theme', label: 'Tema' },
  ];

  return (
    <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 transition-colors duration-300">
      <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Left Drawer Trigger + AEUR Icon + Single-line Brand Wordmark */}
        <div className="flex items-center gap-2.5 shrink-0">
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            onClick={onOpenLeftDrawer}
            aria-label="Abrir opções laterais"
            title="Opções e Sair da Conta"
            className="p-2 -ml-2 rounded-lg text-[#0B245B] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </motion.button>

          <motion.button
            type="button"
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => onNavigateView('verify')}
            className="flex items-center gap-2.5 text-left cursor-pointer whitespace-nowrap shrink-0"
          >
            <img
              src="/assets/aistudio/aeur_87aa4ea1.jpg"
              alt="Logótipo da AEUR"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-cover border border-[#0B245B]/20 dark:border-[#FACC15]/30 bg-white shrink-0"
            />
            <span className="font-display text-lg font-semibold tracking-tight text-[#0B245B] dark:text-slate-100 whitespace-nowrap shrink-0">
              AEUR Campus Nacala
            </span>
          </motion.button>
        </div>

        {/* Zone 2: Clean Single-Line Menu Options with Smooth Animated Underline */}
        <nav
          aria-label="Menu principal"
          className="hidden md:flex items-center gap-5 lg:gap-6 text-sm font-medium"
        >
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigateView(item.id)}
                className={`relative py-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'text-[#0B245B] dark:text-[#FACC15] font-semibold'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#0B245B] dark:hover:text-white'
                }`}
              >
                {item.label}
                {isActive && (
                  <motion.span
                    layoutId="activeNavUnderline"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute left-0 right-0 bottom-0 h-0.5 bg-[#CA8A04] dark:bg-[#FACC15] rounded-full"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Account Trigger */}
        <div className="flex items-center shrink-0">
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => onNavigateView('account')}
            className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F6F8FB] dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700/80 transition-colors cursor-pointer max-w-[190px]"
          >
            {avatarSrc ? (
              <img
                src={avatarSrc}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="w-6 h-6 rounded-full object-cover border border-slate-300 dark:border-slate-600 shrink-0"
              />
            ) : (
              <span className="w-6 h-6 rounded-full bg-[#0B245B] dark:bg-[#4A83BD] text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                {displayName.charAt(0).toUpperCase()}
              </span>
            )}
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
              {user || offlineAccount ? displayName : 'Entrar / Conta'}
            </span>
          </motion.button>
        </div>
      </div>
    </header>
  );
};
