import React from 'react';
import { ArrowRight, CheckCircle2, Moon, Sun } from 'lucide-react';
import { motion } from 'motion/react';

interface ThemeAppearanceViewProps {
  theme: 'light' | 'dark';
  onChangeTheme: (next: 'light' | 'dark') => void;
  onGoToVerify: () => void;
}

export const ThemeAppearanceView: React.FC<ThemeAppearanceViewProps> = ({
  theme,
  onChangeTheme,
  onGoToVerify,
}) => {
  return (
    <section className="py-10">
      <div className="max-w-[1200px] mx-auto px-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#4A83BD] dark:text-[#7FB2E5] mb-1">
              Personalização Visual · Preferências do Portal
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-950 dark:text-slate-100">
              Tema e Aparência da Interface
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
              Escolha entre o Modo Claro para leitura diurna ou o Modo Escuro para maior conforto visual em ambientes com pouca iluminação. A preferência fica guardada automaticamente no seu navegador.
            </p>
          </div>

          <button
            type="button"
            onClick={onGoToVerify}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0B245B] dark:text-[#FACC15] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer self-start md:self-auto"
          >
            Voltar à Verificação
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Two Organized Theme Preview Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Modo Claro Card */}
          <motion.button
            type="button"
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.99 }}
            onClick={() => onChangeTheme('light')}
            className={`text-left rounded-xl border-2 p-5 transition-all cursor-pointer bg-white dark:bg-slate-900 ${
              theme === 'light'
                ? 'border-[#0B245B] ring-2 ring-[#0B245B]/15'
                : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            {/* Mini Visual Preview: Light */}
            <div className="rounded-lg border border-slate-200 bg-[#F6F8FB] p-4 mb-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-[#0B245B]" />
                  <span className="h-2.5 w-24 rounded bg-[#0B245B]/80" />
                </div>
                <span className="h-2 w-12 rounded bg-[#CA8A04]" />
              </div>
              <div className="bg-white rounded-md border border-slate-200 p-3 space-y-2">
                <div className="h-2.5 w-2/3 rounded bg-slate-800" />
                <div className="h-2 w-1/2 rounded bg-slate-400" />
                <div className="pt-1 flex items-center gap-2">
                  <span className="h-5 w-20 rounded bg-[#0B245B]" />
                  <span className="h-5 w-16 rounded border border-slate-300 bg-slate-50" />
                </div>
              </div>
            </div>

            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-[#0B245B]/10 text-[#0B245B] flex items-center justify-center shrink-0">
                  <Sun className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Modo Claro (Institucional)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Fundo luminoso com elevado contraste em Azul Rovuma e branco nítido para leitura diurna e impressão de comprovativos.
                  </p>
                </div>
              </div>
              {theme === 'light' && (
                <CheckCircle2 className="w-5 h-5 text-[#0B245B] shrink-0" />
              )}
            </div>
          </motion.button>

          {/* Modo Escuro Card */}
          <motion.button
            type="button"
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.99 }}
            onClick={() => onChangeTheme('dark')}
            className={`text-left rounded-xl border-2 p-5 transition-all cursor-pointer bg-white dark:bg-slate-900 ${
              theme === 'dark'
                ? 'border-[#FACC15] ring-2 ring-[#FACC15]/20'
                : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            {/* Mini Visual Preview: Dark */}
            <div className="rounded-lg border border-slate-800 bg-slate-950 p-4 mb-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-[#FACC15]" />
                  <span className="h-2.5 w-24 rounded bg-slate-200" />
                </div>
                <span className="h-2 w-12 rounded bg-[#4A83BD]" />
              </div>
              <div className="bg-slate-900 rounded-md border border-slate-800 p-3 space-y-2">
                <div className="h-2.5 w-2/3 rounded bg-slate-100" />
                <div className="h-2 w-1/2 rounded bg-slate-500" />
                <div className="pt-1 flex items-center gap-2">
                  <span className="h-5 w-20 rounded bg-[#4A83BD]" />
                  <span className="h-5 w-16 rounded border border-slate-700 bg-slate-800" />
                </div>
              </div>
            </div>

            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-[#FACC15]/15 text-[#CA8A04] dark:text-[#FACC15] flex items-center justify-center shrink-0">
                  <Moon className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Modo Escuro (Conforto Visual)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Superfícies em azul-ardósia profundo com realces em Dourado AEUR e Azul Académico para reduzir a fadiga ocular.
                  </p>
                </div>
              </div>
              {theme === 'dark' && (
                <CheckCircle2 className="w-5 h-5 text-[#CA8A04] dark:text-[#FACC15] shrink-0" />
              )}
            </div>
          </motion.button>
        </div>
      </div>
    </section>
  );
};
