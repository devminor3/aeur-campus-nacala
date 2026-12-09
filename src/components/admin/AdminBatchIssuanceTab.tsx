import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Sparkles,
} from 'lucide-react';
import {
  AdminSessionInfo,
  CategoryCode,
  CertificateRecord,
  CertificateTemplateRecord,
  REPOSITORY_CATEGORIES,
  StudentRecord,
} from '../../types/repository';
import {
  downloadExcelSampleTemplate,
  generateDocxCertificateBlob,
  generatePdfCertificateBlob,
  generateVerificationCode,
  ParsedParticipantRow,
  parseExcelParticipants,
  triggerBlobDownload,
} from '../../lib/certificateGenerator';
import {
  fetchDriveFileArrayBuffer,
  uploadFileToDrive,
} from '../../lib/driveApi';
import {
  saveServerCertificate,
  saveServerStudent,
  sendServerAuditLog,
  submitCertificateIssuanceRequest,
} from '../../lib/adminApi';
import {
  createCertificateRecord,
  getCategoryName,
  logAccessEvent,
  upsertStudentRecord,
} from '../../lib/repositoryService';

interface AdminBatchIssuanceTabProps {
  adminToken: string;
  adminSession: AdminSessionInfo;
  isFirebaseAdmin: boolean;
  driveToken: string | null;
  students: StudentRecord[];
  templates: CertificateTemplateRecord[];
  onDriveSync: () => void;
  onRefreshServerData: () => void;
}

interface GeneratedItemSummary {
  cert: CertificateRecord;
  blob: Blob;
  fileName: string;
}

export const AdminBatchIssuanceTab: React.FC<AdminBatchIssuanceTabProps> = ({
  adminToken,
  adminSession,
  isFirebaseAdmin,
  driveToken,
  students,
  templates,
  onDriveSync,
  onRefreshServerData,
}) => {
  const isSupreme = adminSession.authority === 'supreme';
  const [sourceMode, setSourceMode] = useState<'database' | 'excel'>('database');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [excelRows, setExcelRows] = useState<ParsedParticipantRow[]>([]);
  const [outputFormat, setOutputFormat] = useState<'pdf' | 'docx'>('pdf');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('builtin');
  const [localTemplateFile, setLocalTemplateFile] = useState<File | null>(null);
  const [syncToDrive, setSyncToDrive] = useState(true);
  const [issuing, setIssuing] = useState(false);
  const [generatedItems, setGeneratedItems] = useState<GeneratedItemSummary[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const toggleStudent = (id: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectAllStudents = () => {
    if (selectedStudentIds.length === students.length) {
      setSelectedStudentIds([]);
    } else {
      setSelectedStudentIds(students.map((s) => s.id));
    }
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    try {
      const parsed = await parseExcelParticipants(file);
      if (parsed.length === 0) {
        setFeedback({
          type: 'err',
          text: 'Nenhuma linha válida encontrada. Verifique a coluna "Nome Completo".',
        });
        return;
      }
      setExcelRows(parsed);
      setFeedback({
        type: 'ok',
        text: `${parsed.length} participante(s) importado(s) da base Excel.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Falha ao ler planilha Excel.',
      });
    }
  };

  const handleBatchGenerate = async () => {
    setFeedback(null);
    setGeneratedItems([]);

    const participants: ParsedParticipantRow[] =
      sourceMode === 'database'
        ? students
            .filter((s) => selectedStudentIds.includes(s.id))
            .map((s) => ({
              studentName: s.fullName,
              studentNumber: s.studentNumber,
              phone: s.phone ?? '',
              email: s.email ?? '',
              course: s.course ?? '',
              categoryCode: s.categoryCode,
              eventTitle: s.eventTitle,
              issueDate: new Date().toISOString().slice(0, 10),
              workloadHours: '',
            }))
        : excelRows;

    if (participants.length === 0) {
      setFeedback({
        type: 'err',
        text:
          sourceMode === 'database'
            ? 'Selecione pelo menos um estudante cadastrado.'
            : 'Importe uma planilha Excel com participantes.',
      });
      return;
    }

    setIssuing(true);
    try {
      let templateBuffer: ArrayBuffer | undefined;
      let templateName = 'Modelo Institucional AEUR Nacala';

      if (localTemplateFile) {
        templateBuffer = await localTemplateFile.arrayBuffer();
        templateName = localTemplateFile.name;
      } else if (selectedTemplateId !== 'builtin') {
        const chosen = templates.find((t) => t.id === selectedTemplateId);
        if (chosen) {
          templateName = chosen.name;
          if (chosen.driveFileId && driveToken) {
            templateBuffer = await fetchDriveFileArrayBuffer(
              driveToken,
              chosen.driveFileId
            );
          }
        }
      }

      // Standard admins (Vice-Coordinator Zélia & Secretary Achime) submit to Coordinator Pedro
      if (!isSupreme) {
        const preparedPayloads = participants.map((row) => {
          const catCode: CategoryCode = row.categoryCode || '01';
          const verificationCode = generateVerificationCode(catCode);
          return {
            verificationCode,
            studentName: row.studentName,
            studentNumber: row.studentNumber || undefined,
            categoryCode: catCode,
            categoryName: getCategoryName(catCode),
            eventTitle: row.eventTitle,
            issueDate: row.issueDate,
            fileType: outputFormat,
            templateName,
            workloadHours: row.workloadHours || undefined,
          };
        });

        const req = await submitCertificateIssuanceRequest(adminToken, {
          sourceMode,
          outputFormat,
          templateName,
          certificates: preparedPayloads,
        });

        onRefreshServerData();
        setFeedback({
          type: 'ok',
          text: `Pedido #${req.id.slice(-6)} com ${preparedPayloads.length} certificado(s) enviado para autorização do Coordenador Pedro Julião da Costa Nobre Júnior. Após aprovação na aba "Contas e Autorizações", serão publicados no repositório.`,
        });
        return;
      }

      // Supreme Admin (Coordinator Pedro) issues directly into repository + Google Drive
      const createdSummaries: GeneratedItemSummary[] = [];

      for (const row of participants) {
        const catCode: CategoryCode = row.categoryCode || '01';
        const verificationCode = generateVerificationCode(catCode);
        const categoryName = getCategoryName(catCode);

        const certBase = {
          verificationCode,
          studentName: row.studentName,
          studentNameLower: row.studentName.toLowerCase(),
          studentNumber: row.studentNumber || undefined,
          categoryCode: catCode,
          categoryName,
          eventTitle: row.eventTitle,
          issueDate: row.issueDate,
          status: 'Disponível' as const,
          fileType: outputFormat,
          templateName,
          workloadHours: row.workloadHours || undefined,
          isPublic: true,
        };

        const blob =
          outputFormat === 'pdf'
            ? await generatePdfCertificateBlob(certBase, templateBuffer)
            : await generateDocxCertificateBlob(certBase, templateBuffer);

        const fileName = `${verificationCode}_${row.studentName.replace(
          /\s+/g,
          '_'
        )}.${outputFormat}`;

        let driveFileId: string | undefined;
        let driveWebViewLink: string | undefined;
        let driveDownloadLink: string | undefined;

        if (syncToDrive && driveToken) {
          const uploaded = await uploadFileToDrive(
            driveToken,
            blob,
            fileName,
            outputFormat === 'pdf'
              ? 'application/pdf'
              : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            catCode
          );
          driveFileId = uploaded.id;
          driveWebViewLink = uploaded.webViewLink;
          driveDownloadLink = uploaded.webContentLink;
        }

        const savedCert = await saveServerCertificate(adminToken, {
          ...certBase,
          driveFileId,
          driveWebViewLink,
          driveDownloadLink,
        });

        const existingStudent = students.find(
          (s) =>
            (row.studentNumber && s.studentNumber === row.studentNumber) ||
            s.fullName.toLowerCase() === row.studentName.toLowerCase()
        );

        await saveServerStudent(adminToken, {
          id: existingStudent?.id,
          studentNumber:
            row.studentNumber || existingStudent?.studentNumber || verificationCode,
          fullName: row.studentName,
          phone: row.phone || existingStudent?.phone,
          email: row.email || existingStudent?.email,
          course: row.course || existingStudent?.course,
          categoryCode: catCode,
          eventTitle: row.eventTitle,
          emissionStatus: 'Disponível',
          verificationCode,
          notes: existingStudent?.notes,
        });

        if (isFirebaseAdmin) {
          await createCertificateRecord({
            verificationCode,
            studentName: row.studentName,
            studentNumber: row.studentNumber || undefined,
            categoryCode: catCode,
            categoryName,
            eventTitle: row.eventTitle,
            issueDate: row.issueDate,
            status: 'Disponível',
            fileType: outputFormat,
            driveFileId,
            driveWebViewLink,
            driveDownloadLink,
            templateName,
            workloadHours: row.workloadHours || undefined,
            isPublic: true,
          }).catch(() => undefined);

          await upsertStudentRecord(
            {
              studentNumber:
                row.studentNumber || existingStudent?.studentNumber || verificationCode,
              fullName: row.studentName,
              phone: row.phone || existingStudent?.phone,
              email: row.email || existingStudent?.email,
              course: row.course || existingStudent?.course,
              categoryCode: catCode,
              eventTitle: row.eventTitle,
              emissionStatus: 'Disponível',
              verificationCode,
              notes: existingStudent?.notes,
            },
            existingStudent?.id
          ).catch(() => undefined);
        }

        createdSummaries.push({
          cert: savedCert,
          blob,
          fileName,
        });
      }

      if (syncToDrive && driveToken) {
        onDriveSync();
      }

      await sendServerAuditLog(adminToken, {
        action: 'certificate_issue',
        targetType: 'certificate',
        targetLabel: `Emissão em lote (${createdSummaries.length} certificados)`,
        details: `Formato ${outputFormat.toUpperCase()} · Fonte: ${
          sourceMode === 'database' ? 'Banco de Dados do App' : 'Excel'
        } · Autorizado por ${adminSession.fullName}`,
      });
      if (isFirebaseAdmin) {
        await logAccessEvent({
          action: 'certificate_issue',
          targetType: 'certificate',
          targetLabel: `Emissão em lote (${createdSummaries.length} certificados)`,
          details: `Formato ${outputFormat.toUpperCase()}`,
        });
      }

      onRefreshServerData();
      setGeneratedItems(createdSummaries);
      setFeedback({
        type: 'ok',
        text: `${createdSummaries.length} certificado(s) emitido(s) com sucesso e disponíveis para verificação e download.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Erro ao gerar certificados em lote.',
      });
    } finally {
      setIssuing(false);
    }
  };

  return (
    <div className="space-y-6">
      {!isSupreme && (
        <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/80 dark:bg-amber-950/40 flex items-start gap-3">
          <Clock className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
            <strong>Hierarquia de Emissão ({adminSession.cargo}):</strong> Os certificados
            preparados aqui serão submetidos automaticamente para autorização do
            Coordenador <strong>Pedro Julião da Costa Nobre Júnior</strong>{' '}
            antes de ficarem disponíveis no repositório público.
          </div>
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#0B245B] dark:text-slate-100">
              Emissão Automática de Certificados
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Gere certificados personalizados a partir dos estudantes cadastrados no aplicativo ou via base Excel.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setSourceMode('database')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                sourceMode === 'database'
                  ? 'bg-white dark:bg-slate-900 text-[#0B245B] dark:text-[#FACC15] shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Banco de Dados ({students.length})
            </button>
            <button
              type="button"
              onClick={() => setSourceMode('excel')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                sourceMode === 'excel'
                  ? 'bg-white dark:bg-slate-900 text-[#0B245B] dark:text-[#FACC15] shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Base Excel (.xlsx)
            </button>
          </div>
        </div>

        {sourceMode === 'database' ? (
          <div className="border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-[#F6F8FB] dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Selecionar Estudantes ({selectedStudentIds.length} selecionados)
              </span>
              <button
                type="button"
                onClick={selectAllStudents}
                className="text-xs font-semibold text-[#0B245B] dark:text-[#7FB2E5] hover:underline cursor-pointer"
              >
                {selectedStudentIds.length === students.length && students.length > 0
                  ? 'Desmarcar todos'
                  : 'Selecionar todos'}
              </button>
            </div>
            {students.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Nenhum estudante cadastrado ainda. Cadastre na opção "Estudantes e Status" ou importe via Excel.
              </div>
            ) : (
              <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {students.map((st) => (
                  <label
                    key={st.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={selectedStudentIds.includes(st.id)}
                        onChange={() => toggleStudent(st.id)}
                        className="rounded border-slate-300 dark:border-slate-600"
                      />
                      <span className="font-mono-tabular text-slate-500 dark:text-slate-400 shrink-0">
                        {st.studentNumber}
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {st.fullName}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 truncate hidden sm:inline">
                        {st.eventTitle}
                      </span>
                    </div>
                    <span className="text-slate-600 dark:text-slate-300 shrink-0">
                      {st.emissionStatus}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-5 bg-[#F6F8FB] dark:bg-slate-800/60 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Importar Lista de Participantes em Excel
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Colunas aceites: Nome Completo, Numero de Estudante, Telefone, Categoria (01-05), Evento, Carga Horaria, Data.
                </p>
              </div>
              <button
                type="button"
                onClick={downloadExcelSampleTemplate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B245B] dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Baixar Modelo Excel
              </button>
            </div>

            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleExcelUpload}
              className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#0B245B] dark:file:bg-[#4A83BD] file:text-white hover:file:bg-[#081A44]"
            />

            {excelRows.length > 0 && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {excelRows.map((r, i) => (
                  <div
                    key={`${r.studentName}-${i}`}
                    className="px-3.5 py-2 flex items-center justify-between text-xs gap-2"
                  >
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {r.studentName}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 truncate">
                      {r.eventTitle}
                    </span>
                    <span className="font-mono-tabular text-slate-500 dark:text-slate-400 shrink-0">
                      Pasta {r.categoryCode}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Formato de Emissão
            </label>
            <select
              value={outputFormat}
              onChange={(e) => setOutputFormat(e.target.value as 'pdf' | 'docx')}
              className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            >
              <option value="pdf">PDF Oficial (.pdf)</option>
              <option value="docx">Word Editável (.docx)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Modelo Registado
            </label>
            <select
              value={selectedTemplateId}
              onChange={(e) => setSelectedTemplateId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            >
              <option value="builtin">Modelo Oficial Padrão AEUR</option>
              {templates
                .filter((t) => t.format === outputFormat)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} (Pasta {t.categoryCode})
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Ou usar arquivo modelo local
            </label>
            <input
              type="file"
              accept={outputFormat === 'pdf' ? '.pdf' : '.docx'}
              onChange={(e) => setLocalTemplateFile(e.target.files?.[0] ?? null)}
              className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-2 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-100 dark:file:bg-slate-800 file:text-slate-800 dark:file:text-slate-100"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
          {isSupreme ? (
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={syncToDrive}
                onChange={(e) => setSyncToDrive(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600"
              />
              Enviar certificados gerados automaticamente para o Google Drive
              {!driveToken && ' (conecte o Google Drive para enviar)'}
            </label>
          ) : (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Será encaminhado ao Coordenador Pedro para autorização final.
            </span>
          )}

          <button
            type="button"
            onClick={handleBatchGenerate}
            disabled={issuing}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] dark:hover:bg-[#3A6FA6] transition-colors cursor-pointer disabled:opacity-60"
          >
            <Sparkles className="w-4 h-4" />
            {issuing
              ? 'A processar...'
              : isSupreme
                ? 'Emitir Certificados Automáticos'
                : 'Submeter para Autorização do Coordenador'}
          </button>
        </div>

        {feedback && (
          <div
            className={`p-3.5 rounded-lg border text-xs ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
                : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {generatedItems.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              Certificados Emitidos ({generatedItems.length})
            </h4>
            <button
              type="button"
              onClick={() =>
                generatedItems.forEach((item) =>
                  triggerBlobDownload(item.blob, item.fileName)
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0B245B] dark:bg-[#4A83BD] rounded-lg hover:bg-[#081A44] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Baixar Todos
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {generatedItems.map((item) => (
              <div
                key={item.cert.verificationCode}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div>
                  <span className="font-mono-tabular font-semibold text-[#0B245B] dark:text-[#FACC15] mr-2">
                    {item.cert.verificationCode}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {item.cert.studentName}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 ml-2">
                    ·{' '}
                    {
                      REPOSITORY_CATEGORIES.find(
                        (c) => c.code === item.cert.categoryCode
                      )?.shortTitle
                    }
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => triggerBlobDownload(item.blob, item.fileName)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer self-start sm:self-auto"
                >
                  <Download className="w-3.5 h-3.5" />
                  Baixar {outputFormat.toUpperCase()}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
