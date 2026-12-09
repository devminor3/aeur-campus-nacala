import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AdminSetupRequiredError,
  claimInitialAdmin,
  loginAdminWithPassword,
} from '../lib/adminApi';
import { AdminSessionInfo } from '../types/repository';

interface AdminLoginGateProps {
  onAuthenticated: (token: string, admin: AdminSessionInfo) => void;
}

export const AdminLoginGate: React.FC<AdminLoginGateProps> = ({
  onAuthenticated,
}) => {
  const [adminIdInput, setAdminIdInput] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showId, setShowId] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [setupContext, setSetupContext] = useState<{
    fullName: string;
    cargo: string;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await loginAdminWithPassword(adminIdInput, password);
      onAuthenticated(res.token, res.admin);
    } catch (err) {
      if (err instanceof AdminSetupRequiredError) {
        setSetupContext({ fullName: err.fullName, cargo: err.cargo });
        setError(null);
      } else {
        setError(err instanceof Error ? err.message : 'Credenciais inválidas.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      setError('A senha administrativa deve ter pelo menos 6 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setError('As senhas não coincidem.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await claimInitialAdmin(adminIdInput, password);
      onAuthenticated(res.token, res.admin);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao definir senha administrativa.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="py-12">
      <div className="max-w-md mx-auto px-6">
        <AnimatePresence mode="wait">
          <motion.div
            key={setupContext ? 'claim-mode' : 'login-mode'}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-7 space-y-5"
          >
            <div className="flex items-center gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <img
                src="/assets/aistudio/aeur_87aa4ea1.jpg"
                alt="AEUR"
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-full object-cover border border-[#0B245B]/20 dark:border-slate-700 bg-white shrink-0"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#CA8A04] dark:text-[#FACC15]">
                  Área Restrita AEUR Nacala
                </p>
                <h1 className="font-display text-xl font-semibold text-[#0B245B] dark:text-slate-100">
                  {setupContext ? setupContext.cargo : 'Acesso Administrativo'}
                </h1>
              </div>
            </div>

            {setupContext && (
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {`Primeiro acesso identificado para ${setupContext.fullName}. Defina e confirme a sua senha pessoal para ativar a conta administrativa.`}
              </p>
            )}

            {error && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
                {error}
              </div>
            )}

            {!setupContext ? (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    ID de Administrador
                  </label>
                  <div className="relative flex items-center">
                    <KeyRound className="w-4 h-4 text-slate-400 ml-3 absolute" />
                    <input
                      type={showId ? 'text' : 'password'}
                      required
                      autoComplete="off"
                      value={adminIdInput}
                      onChange={(e) => setAdminIdInput(e.target.value)}
                      placeholder="Introduza o seu ID confidencial"
                      className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg font-mono-tabular focus:outline-none focus:border-[#0B245B] dark:focus:border-[#FACC15]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowId((prev) => !prev)}
                      className="absolute right-2.5 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      aria-label={showId ? 'Ocultar ID' : 'Mostrar ID'}
                    >
                      {showId ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Senha Administrativa
                  </label>
                  <div className="relative flex items-center">
                    <Lock className="w-4 h-4 text-slate-400 ml-3 absolute" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B] dark:focus:border-[#FACC15]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <motion.button
                  type="submit"
                  disabled={submitting}
                  whileTap={{ scale: 0.98 }}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] dark:hover:bg-[#3A6FA6] transition-colors cursor-pointer disabled:opacity-60"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {submitting ? 'A validar...' : 'Entrar no Modo Administrativo'}
                </motion.button>
              </form>
            ) : (
              <form onSubmit={handleClaim} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nova Senha Pessoal (mín. 6 caracteres)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B] dark:focus:border-[#FACC15]"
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
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2.5 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B] dark:focus:border-[#FACC15]"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSetupContext(null);
                      setPassword('');
                      setConfirmPassword('');
                      setError(null);
                    }}
                    className="px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    Voltar
                  </button>
                  <motion.button
                    type="submit"
                    disabled={submitting}
                    whileTap={{ scale: 0.98 }}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    {submitting ? 'A ativar...' : 'Ativar Credencial e Entrar'}
                  </motion.button>
                </div>
              </form>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
};
