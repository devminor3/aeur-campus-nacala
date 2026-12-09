import React, { useState } from 'react';
import { MessageCircle, Plus, Trash2 } from 'lucide-react';
import {
  CategoryCode,
  EMISSION_STATUS_OPTIONS,
  EmissionStatus,
  REPOSITORY_CATEGORIES,
  StudentRecord,
} from '../../types/repository';
import {
  deleteServerStudent,
  saveServerStudent,
  sendServerAuditLog,
  updateServerStudentStatus,
} from '../../lib/adminApi';
import {
  deleteStudentRecord,
  logAccessEvent,
  updateStudentEmissionStatus,
  upsertStudentRecord,
} from '../../lib/repositoryService';
import { ConfirmModal } from '../ConfirmModal';

interface AdminStudentsTabProps {
  adminToken: string;
  isFirebaseAdmin: boolean;
  students: StudentRecord[];
  onRefreshServerData: () => void;
}

export const AdminStudentsTab: React.FC<AdminStudentsTabProps> = ({
  adminToken,
  isFirebaseAdmin,
  students,
  onRefreshServerData,
}) => {
  const [studentNumber, setStudentNumber] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [course, setCourse] = useState('');
  const [categoryCode, setCategoryCode] = useState<CategoryCode>('01');
  const [eventTitle, setEventTitle] = useState('');
  const [emissionStatus, setEmissionStatus] =
    useState<EmissionStatus>('Pendente');
  const [saving, setSaving] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = useState<StudentRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const saved = await saveServerStudent(adminToken, {
        studentNumber,
        fullName,
        phone: phone || undefined,
        email: email || undefined,
        course: course || undefined,
        categoryCode,
        eventTitle,
        emissionStatus,
      });

      if (isFirebaseAdmin) {
        await upsertStudentRecord({
          studentNumber,
          fullName,
          phone: phone || undefined,
          email: email || undefined,
          course: course || undefined,
          categoryCode,
          eventTitle,
          emissionStatus,
        }).catch(() => undefined);

        await logAccessEvent({
          action: 'status_update',
          targetType: 'student',
          targetId: saved.id,
          targetLabel: `${fullName} (${studentNumber})`,
          categoryCode,
          details: `Estudante cadastrado com status "${emissionStatus}"`,
        }).catch(() => undefined);
      }

      await sendServerAuditLog(adminToken, {
        action: 'status_update',
        targetType: 'student',
        targetId: saved.id,
        targetLabel: `${fullName} (${studentNumber})`,
        categoryCode,
        details: `Estudante cadastrado com status "${emissionStatus}"`,
      });

      onRefreshServerData();
      setStudentNumber('');
      setFullName('');
      setPhone('');
      setEmail('');
      setCourse('');
      setEventTitle('');
      setFeedback({ type: 'ok', text: 'Estudante cadastrado no registo.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao cadastrar estudante.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (st: StudentRecord, nextStatus: EmissionStatus) => {
    try {
      await updateServerStudentStatus(adminToken, st.id, nextStatus);
      if (isFirebaseAdmin) {
        await updateStudentEmissionStatus(st, nextStatus).catch(() => undefined);
      }
      onRefreshServerData();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao atualizar status.',
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteServerStudent(adminToken, deleteTarget.id);
      if (isFirebaseAdmin) {
        await deleteStudentRecord(deleteTarget.id).catch(() => undefined);
      }
      onRefreshServerData();
      setFeedback({
        type: 'ok',
        text: `Registo de ${deleteTarget.fullName} removido.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao eliminar registo.',
      });
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const filteredStudents = students.filter((s) => {
    const q = searchFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      s.fullName.toLowerCase().includes(q) ||
      s.studentNumber.toLowerCase().includes(q) ||
      (s.verificationCode ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleAddStudent}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
      >
        <div>
          <h2 className="font-display text-lg font-semibold text-[#0B245B] dark:text-slate-100">
            Cadastrar Número de Estudante e Status de Emissão
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            As alterações de status refletem em tempo real na pesquisa pública de verificação.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
              Nome Completo
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nome do estudante"
              className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Contacto / WhatsApp
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+25884..."
              className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg font-mono-tabular focus:outline-none focus:border-[#0B245B]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Curso / Faculdade
            </label>
            <input
              type="text"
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
              Categoria do Certificado
            </label>
            <select
              value={categoryCode}
              onChange={(e) => setCategoryCode(e.target.value as CategoryCode)}
              className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            >
              {REPOSITORY_CATEGORIES.filter(
                (c) => Number(c.code) >= 1 && Number(c.code) <= 5
              ).map((cat) => (
                <option key={cat.code} value={cat.code}>
                  {cat.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Evento / Formação / Atividade
            </label>
            <input
              type="text"
              required
              value={eventTitle}
              onChange={(e) => setEventTitle(e.target.value)}
              placeholder="Ex: Seminário de Inovação Académica"
              className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-[#0B245B]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Status Inicial
            </label>
            <select
              value={emissionStatus}
              onChange={(e) =>
                setEmissionStatus(e.target.value as EmissionStatus)
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            >
              {EMISSION_STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          {feedback ? (
            <span
              className={`text-xs font-medium ${
                feedback.type === 'ok'
                  ? 'text-emerald-800 dark:text-emerald-300'
                  : 'text-red-700 dark:text-red-300'
              }`}
            >
              {feedback.text}
            </span>
          ) : (
            <span />
          )}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] cursor-pointer disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'A guardar...' : 'Cadastrar Estudante'}
          </button>
        </div>
      </form>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Estudantes e Status em Tempo Real ({filteredStudents.length})
          </h4>
          <input
            type="text"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder="Filtrar por nome, número ou código..."
            className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg w-full sm:w-64 focus:outline-none focus:border-[#0B245B]"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-3 font-semibold">N.º Estudante</th>
                <th className="py-2.5 px-3 font-semibold">Nome Completo</th>
                <th className="py-2.5 px-3 font-semibold">Evento / Pasta</th>
                <th className="py-2.5 px-3 font-semibold">Código</th>
                <th className="py-2.5 px-3 font-semibold">Status (Tempo Real)</th>
                <th className="py-2.5 pl-3 text-right font-semibold">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredStudents.map((st) => {
                const cleanPhone = (st.phone ?? '').replace(/\D/g, '');
                const waText = `Olá ${st.fullName}, o status do seu certificado da AEUR Campus Nacala (${st.eventTitle}) foi atualizado para: ${st.emissionStatus}.${
                  st.verificationCode
                    ? ` Código de verificação: ${st.verificationCode}`
                    : ''
                }`;
                return (
                  <tr key={st.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 pr-3 font-mono-tabular font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {st.studentNumber}
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {st.fullName}
                      </p>
                      {st.phone && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                          {st.phone}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <p className="text-slate-800 dark:text-slate-200">{st.eventTitle}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Pasta {st.categoryCode}
                      </p>
                    </td>
                    <td className="py-3 px-3 font-mono-tabular text-[#0B245B] dark:text-[#FACC15] whitespace-nowrap">
                      {st.verificationCode || '—'}
                    </td>
                    <td className="py-3 px-3">
                      <select
                        value={st.emissionStatus}
                        onChange={(e) =>
                          handleStatusChange(st, e.target.value as EmissionStatus)
                        }
                        className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0B245B]"
                      >
                        {EMISSION_STATUS_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 pl-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {cleanPhone && (
                          <a
                            href={`https://wa.me/${cleanPhone}?text=${encodeURIComponent(
                              waText
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 rounded-md"
                            title="Notificar estudante via WhatsApp"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(st)}
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded-md cursor-pointer"
                          aria-label={`Remover ${st.fullName}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredStudents.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="py-8 text-center text-slate-500 dark:text-slate-400 text-xs"
                  >
                    Nenhum estudante encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmModal
        isOpen={deleteTarget !== null}
        title="Remover registo do estudante"
        description={`Confirmar a remoção de ${deleteTarget?.fullName ?? ''} (${deleteTarget?.studentNumber ?? ''})?`}
        confirmLabel="Remover"
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
