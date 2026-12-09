import React from 'react';
import { Info } from 'lucide-react';
import { motion } from 'motion/react';

const OBJECTIVES: string[] = [
  'Defender os direitos dos estudantes da UniROVUMA, sem excepção nem descriminação;',
  'Promover a prática de actividades culturais, desportivas e recreativas no seio da comunidade académica;',
  'Promover colóquios (conferências, palestras, seminários e debates) no âmbito académico;',
  'Servir de elo entre a comunidade estudantil e a Direcção da UniRovuma;',
  'Representar os estudantes nos órgãos colegiais da UniRovuma;',
  'Promover actividades de pesquisa e extensão científica e sua divulgação no seio da comunidade académica;',
  'Conceder apoio psicossocial e académico aos estudantes em situação de necessidade;',
  'Estabelecer laços de cooperação com organizações similares e outras associações Nacionais e Internacionais cujos princípios não contrariem os da AEUR;',
  'Promover a imagem do estudante assim como da UniRovuma, dentro e fora da instituição.',
];

export const AboutAEURSection: React.FC = () => {
  return (
    <section className="py-10">
      <div className="max-w-[1200px] mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="grid grid-cols-1 lg:grid-cols-12 gap-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
        >
          <div className="lg:col-span-4 relative min-h-[220px] bg-slate-100 dark:bg-slate-800">
            <img
              src="/assets/aistudio/Picsart_26-10-21_11-53-02-482_4f92682f.jpg"
              alt="Universidade Rovuma – Campus Nacala"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover lg:absolute lg:inset-0"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B245B]/85 via-[#0B245B]/20 to-transparent flex items-end p-5">
              <div className="flex items-center gap-2.5 text-white">
                <img
                  src="/assets/aistudio/aeur_87aa4ea1.jpg"
                  alt="Emblema da AEUR"
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-full object-cover bg-white border-2 border-[#FACC15]/70"
                />
                <p className="text-sm font-semibold font-display">AEUR</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-8 p-6 sm:p-8 space-y-5">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#CA8A04] dark:text-[#FACC15] mb-1.5">
                <Info className="w-3.5 h-3.5" />
                Sobre a AEUR
              </p>
              <h2 className="font-display text-xl font-semibold text-[#0B245B] dark:text-slate-100">
                Associação dos Estudantes da Universidade Rovuma
              </h2>
            </div>

            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              A Associação dos Estudantes da Universidade Rovuma, designada pela
              sigla AEUR, é uma organização apartidária, constituída por tempo
              indeterminado de carácter não lucrativo, que integram todos os
              estudantes da UniRovuma.
            </p>
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              A AEUR tem como missão servir com zelo, dignidade, responsabilidade
              e respeito aos desígnios dos estudantes da Universidade Rovuma, na
              sua formação científico, cultural e humana.
            </p>

            <div>
              <h3 className="text-sm font-semibold text-[#0B245B] dark:text-slate-100 mb-2">
                São objectivos da AEUR os seguintes:
              </h3>
              <ol className="space-y-2">
                {OBJECTIVES.map((text, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300"
                  >
                    <span className="w-5 h-5 rounded-full bg-[#0B245B] dark:bg-[#4A83BD] text-white text-[11px] font-semibold flex items-center justify-center shrink-0 mt-0.5">
                      {String.fromCharCode(97 + i)}
                    </span>
                    <span className="leading-relaxed">{text}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
};
