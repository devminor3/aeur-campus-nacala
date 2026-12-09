import React, { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { motion } from 'motion/react';
import { WHATSAPP_COORDINATOR_NUMBER } from '../types/repository';

export const WhatsAppSupportSection: React.FC = () => {
  const [studentName, setStudentName] = useState('');
  const [referenceCode, setReferenceCode] = useState('');
  const [questionTopic, setQuestionTopic] = useState(
    'Dúvida sobre emissão de certificado'
  );

  const composedMessage = `Olá Coordenador da AEUR Campus Nacala! ${
    studentName.trim() ? `Sou ${studentName.trim()}. ` : ''
  }${
    referenceCode.trim()
      ? `Referência/Número: ${referenceCode.trim()}. `
      : ''
  }Assunto: ${questionTopic}. Preciso de apoio com a emissão do meu documento.`;

  const whatsappUrl = `https://wa.me/${WHATSAPP_COORDINATOR_NUMBER}?text=${encodeURIComponent(
    composedMessage
  )}`;

  return (
    <section className="py-10">
      <div className="max-w-[1200px] mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
        >
          <div className="lg:col-span-5 relative min-h-[260px] bg-slate-100 dark:bg-slate-800">
            <img
              src="/assets/aistudio/Picsart_26-10-21_11-53-02-482_4f92682f.jpg"
              alt="Faculdade Universidade Rovuma – Campus Nacala"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover lg:absolute lg:inset-0"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B245B]/80 via-transparent to-transparent flex items-end p-5">
              <div className="flex items-center gap-2.5">
                <img
                  src="/assets/aistudio/aeur_87aa4ea1.jpg"
                  alt="AEUR"
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-full object-cover bg-white"
                />
                <div className="text-white text-xs">
                  <p className="font-semibold">Coordenação AEUR Nacala</p>
                  <p className="text-slate-200">Atendimento aos Estudantes</p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#CA8A04] dark:text-[#FACC15] mb-1.5">
                Atendimento Direto · Coordenação AEUR Nacala
              </p>
              <h1 className="font-display text-2xl font-semibold text-slate-950 dark:text-slate-100">
                Suporte ao Estudante via WhatsApp
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                Envie uma mensagem direta ao coordenador da Associação dos
                Estudantes (+258 86 143 8146) para esclarecer dúvidas sobre
                prazos de emissão, correções ou códigos de verificação.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Seu Nome Completo
                  </label>
                  <input
                    type="text"
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="Ex: Maria João Armando"
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Código ou N.º de Estudante
                  </label>
                  <input
                    type="text"
                    value={referenceCode}
                    onChange={(e) => setReferenceCode(e.target.value)}
                    placeholder="Ex: 20240148 ou AEUR-2026-..."
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg font-mono-tabular focus:outline-none focus:border-[#0B245B]"
                  />
                </div>
              </div>

              <div className="mt-3">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Motivo do Contacto
                </label>
                <select
                  value={questionTopic}
                  onChange={(e) => setQuestionTopic(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0B245B]"
                >
                  <option value="Dúvida sobre emissão de certificado">
                    Dúvida sobre emissão de certificado
                  </option>
                  <option value="Correção de nome ou dados no documento">
                    Correção de nome ou dados no documento
                  </option>
                  <option value="Código de verificação não localizado">
                    Código de verificação não localizado
                  </option>
                  <option value="Solicitação de segunda via ou arquivo histórico">
                    Solicitação de segunda via ou arquivo histórico
                  </option>
                </select>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
              <span className="font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
                WhatsApp Coordenação: +258 86 143 8146
              </span>
              <motion.a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                whileTap={{ scale: 0.98 }}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#15803D] rounded-lg hover:bg-[#166534] transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4" />
                Pedir Ajuda via WhatsApp
              </motion.a>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
};
