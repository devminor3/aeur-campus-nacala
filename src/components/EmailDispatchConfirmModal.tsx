import React from 'react';
import { ExternalLink, Mail, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

export interface EmailConfirmationDetails {
  title: string;
  description: string;
  recipients: string[];
  subject: string;
  attachmentName?: string;
  confirmLabel?: string;
  fallbackMailtoHref?: string;
}

interface EmailDispatchConfirmModalProps {
  open: boolean;
  busy?: boolean;
  details: EmailConfirmationDetails | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export const EmailDispatchConfirmModal: React.FC<EmailDispatchConfirmModalProps> = ({
  open,
  busy = false,
  details,
  onConfirm,
  onCancel,
}) => {
  return (
    <AnimatePresence>
      {open && details && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="email-confirm-title"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-[#0B245B]/10 dark:bg-[#4A83BD]/20 text-[#0B245B] dark:text-[#7FB2E5] flex items-center justify-center shrink-0">
                  <Mail className="w-5 h-5" />
                </div>
                <div>
                  <h2
                    id="email-confirm-title"
                    className="font-display text-base font-semibold text-slate-950 dark:text-slate-100"
                  >
                    {details.title}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Confirmação de envio de notificação e pedido de autorização
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={onCancel}
                aria-label="Cancelar"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {details.description}
            </p>

            <div className="p-3.5 rounded-lg bg-[#F6F8FB] dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
              <div>
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Destinatário(s):{' '}
                </span>
                <span className="font-mono-tabular text-[#0B245B] dark:text-[#FACC15]">
                  {details.recipients.join(', ')}
                </span>
              </div>
              <div>
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Assunto:{' '}
                </span>
                <span className="text-slate-800 dark:text-slate-200">
                  {details.subject}
                </span>
              </div>
              {details.attachmentName && (
                <div>
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Anexo Excel:{' '}
                  </span>
                  <span className="font-mono-tabular text-emerald-700 dark:text-emerald-400">
                    {details.attachmentName}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
              {details.fallbackMailtoHref ? (
                <a
                  href={details.fallbackMailtoHref}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B245B] dark:text-[#7FB2E5] hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Abrir no App de E-mail
                </a>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2.5 ml-auto">
                <button
                  type="button"
                  disabled={busy}
                  onClick={onCancel}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={onConfirm}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] hover:bg-[#081A44] rounded-lg cursor-pointer disabled:opacity-60"
                >
                  <Mail className="w-3.5 h-3.5" />
                  {busy ? 'A enviar mensagem...' : details.confirmLabel || 'Confirmar e Enviar'}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
