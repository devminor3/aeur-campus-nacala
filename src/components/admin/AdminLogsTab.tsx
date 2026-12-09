import React, { useState } from 'react';
import { Activity } from 'lucide-react';
import { AccessLogRecord, LogActionType } from '../../types/repository';

interface AdminLogsTabProps {
  logs: AccessLogRecord[];
}

const ACTION_LABELS: Record<LogActionType, string> = {
  search: 'Pesquisa',
  verify: 'Verificação',
  download: 'Download',
  upload: 'Upload',
  permission_change: 'Permissão',
  status_update: 'Status',
  certificate_issue: 'Emissão',
  login: 'Login',
  account_register: 'Registo de Conta',
  authorization: 'Autorização',
};

function formatTimestamp(ts: unknown): string {
  if (!ts) return 'Agora';
  if (typeof ts === 'string') {
    const parsed = new Date(ts);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleString('pt-PT', {
        dateStyle: 'short',
        timeStyle: 'medium',
      });
    }
  }
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'toDate' in ts &&
    typeof (ts as { toDate: () => Date }).toDate === 'function'
  ) {
    return (ts as { toDate: () => Date })
      .toDate()
      .toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'medium' });
  }
  return 'Registado';
}

export const AdminLogsTab: React.FC<AdminLogsTabProps> = ({ logs }) => {
  const [actionFilter, setActionFilter] = useState<'all' | LogActionType>('all');
  const [textFilter, setTextFilter] = useState('');

  const filtered = logs.filter((log) => {
    if (actionFilter !== 'all' && log.action !== actionFilter) return false;
    const q = textFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      log.targetLabel.toLowerCase().includes(q) ||
      (log.actorEmail ?? '').toLowerCase().includes(q) ||
      (log.actorName ?? '').toLowerCase().includes(q) ||
      (log.details ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Activity className="w-5 h-5 text-[#0B245B] dark:text-[#7FB2E5]" />
            Logs de Acesso e Auditoria ({filtered.length})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Registo imutável em tempo real de pesquisas, downloads, contas registadas, autorizações e alterações administrativas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={actionFilter}
            onChange={(e) =>
              setActionFilter(e.target.value as 'all' | LogActionType)
            }
            className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
          >
            <option value="all">Todas as ações</option>
            {Object.entries(ACTION_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={textFilter}
            onChange={(e) => setTextFilter(e.target.value)}
            placeholder="Filtrar por utilizador ou documento..."
            className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg w-56 focus:outline-none focus:border-[#0B245B]"
          />
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <th className="py-2.5 pr-3 font-semibold">Data / Hora</th>
              <th className="py-2.5 px-3 font-semibold">Ação</th>
              <th className="py-2.5 px-3 font-semibold">Utilizador / UID</th>
              <th className="py-2.5 px-3 font-semibold">Alvo</th>
              <th className="py-2.5 pl-3 font-semibold">Detalhes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((log) => (
              <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <td className="py-2.5 pr-3 font-mono-tabular text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  {formatTimestamp(log.createdAt)}
                </td>
                <td className="py-2.5 px-3 font-semibold text-[#0B245B] dark:text-[#FACC15] whitespace-nowrap">
                  {ACTION_LABELS[log.action] ?? log.action}
                </td>
                <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                  {log.actorEmail || log.actorName || log.actorUid}
                </td>
                <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">
                  {log.targetLabel}
                </td>
                <td className="py-2.5 pl-3 text-slate-500 dark:text-slate-400">
                  {log.details || '—'}
                </td>
              </tr>
            ))}

            {filtered.length === 0 && (
              <tr>
                <td
                  colSpan={5}
                  className="py-8 text-center text-slate-500 dark:text-slate-400"
                >
                  Nenhum evento registado correspondente aos filtros.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
