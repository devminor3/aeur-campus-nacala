import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';
import Docxtemplater from 'docxtemplater';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import PizZip from 'pizzip';
import * as XLSX from 'xlsx';
import {
  CategoryCode,
  CertificateRecord,
  REPOSITORY_CATEGORIES,
} from '../types/repository';

export interface ParsedParticipantRow {
  studentName: string;
  studentNumber: string;
  phone: string;
  email: string;
  course: string;
  categoryCode: CategoryCode;
  eventTitle: string;
  issueDate: string;
  workloadHours: string;
}

function getCategoryTitle(code: CategoryCode): string {
  return (
    REPOSITORY_CATEGORIES.find((c) => c.code === code)?.shortTitle ??
    'Participação'
  );
}

export function generateVerificationCode(categoryCode: CategoryCode): string {
  const year = new Date().getFullYear();
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `AEUR-${year}-${categoryCode}-${suffix}`;
}

export async function generatePdfCertificateBlob(
  cert: Pick<
    CertificateRecord,
    | 'studentName'
    | 'studentNumber'
    | 'verificationCode'
    | 'categoryCode'
    | 'categoryName'
    | 'eventTitle'
    | 'issueDate'
    | 'workloadHours'
  >,
  templatePdfBytes?: ArrayBuffer
): Promise<Blob> {
  if (templatePdfBytes) {
    const pdfDoc = await PDFDocument.load(templatePdfBytes);
    const pages = pdfDoc.getPages();
    const firstPage = pages[0];
    const { width, height } = firstPage.getSize();
    const fontBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontMono = await pdfDoc.embedFont(StandardFonts.CourierBold);

    const nameSize = 24;
    const nameWidth = fontBold.widthOfTextAtSize(cert.studentName, nameSize);
    firstPage.drawText(cert.studentName, {
      x: Math.max(40, (width - nameWidth) / 2),
      y: height * 0.52,
      size: nameSize,
      font: fontBold,
      color: rgb(0.09, 0.14, 0.28),
    });

    const eventLine = `${cert.eventTitle}${cert.workloadHours ? ` (${cert.workloadHours})` : ''}`;
    const eventWidth = fontRegular.widthOfTextAtSize(eventLine, 13);
    firstPage.drawText(eventLine, {
      x: Math.max(40, (width - eventWidth) / 2),
      y: height * 0.43,
      size: 13,
      font: fontRegular,
      color: rgb(0.15, 0.15, 0.18),
    });

    firstPage.drawText(
      `Código de Verificação: ${cert.verificationCode} · Emitido em ${cert.issueDate}`,
      {
        x: 48,
        y: 34,
        size: 9.5,
        font: fontMono,
        color: rgb(0.32, 0.32, 0.36),
      }
    );

    const bytes = await pdfDoc.save();
    return new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  }

  // Official Institutional Landscape A4 Certificate
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([841.89, 595.28]);
  const { width, height } = page.getSize();

  const fontSerifBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const fontSerifItalic = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);
  const fontSans = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontSansBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.CourierBold);

  // Archival paper backdrop
  page.drawRectangle({
    x: 0,
    y: 0,
    width,
    height,
    color: rgb(0.988, 0.99, 0.995),
  });

  // Outer AEUR Navy border
  page.drawRectangle({
    x: 26,
    y: 26,
    width: width - 52,
    height: height - 52,
    borderColor: rgb(0.043, 0.141, 0.357),
    borderWidth: 2.5,
  });

  // Inner Academic Gold border
  page.drawRectangle({
    x: 34,
    y: 34,
    width: width - 68,
    height: height - 68,
    borderColor: rgb(0.79, 0.54, 0.02),
    borderWidth: 1.0,
  });

  // Embed AEUR Logo if reachable
  try {
    const logoRes = await fetch('/assets/aistudio/aeur_87aa4ea1.jpg');
    if (logoRes.ok) {
      const logoBytes = await logoRes.arrayBuffer();
      const logoImg = await pdfDoc.embedJpg(logoBytes);
      page.drawImage(logoImg, {
        x: 56,
        y: height - 134,
        width: 72,
        height: 72,
      });
    }
  } catch {
    // Non-blocking fallback if image unavailable
  }

  const drawCentered = (
    text: string,
    y: number,
    size: number,
    font: typeof fontSerifBold,
    color = rgb(0.06, 0.09, 0.16)
  ) => {
    const textWidth = font.widthOfTextAtSize(text, size);
    page.drawText(text, {
      x: (width - textWidth) / 2,
      y,
      size,
      font,
      color,
    });
  };

  drawCentered(
    'ASSOCIAÇÃO DOS ESTUDANTES DA UNIVERSIDADE ROVUMA',
    height - 82,
    13,
    fontSansBold,
    rgb(0.043, 0.141, 0.357)
  );
  drawCentered(
    'CAMPUS DE NACALA · REPÚBLICA DE MOÇAMBIQUE',
    height - 102,
    10,
    fontSans,
    rgb(0.29, 0.51, 0.74)
  );

  page.drawLine({
    start: { x: 180, y: height - 122 },
    end: { x: width - 180, y: height - 122 },
    thickness: 0.8,
    color: rgb(0.75, 0.7, 0.62),
  });

  drawCentered(
    'CERTIFICADO OFICIAL',
    height - 172,
    30,
    fontSerifBold,
    rgb(0.09, 0.11, 0.16)
  );
  drawCentered(
    `${cert.categoryCode} · ${cert.categoryName || getCategoryTitle(cert.categoryCode)}`,
    height - 196,
    11,
    fontSansBold,
    rgb(0.52, 0.35, 0.08)
  );

  drawCentered(
    'Certificamos para os devidos efeitos académicos e institucionais que',
    height - 246,
    13,
    fontSerifItalic,
    rgb(0.25, 0.25, 0.28)
  );

  const studentDisplay = cert.studentName.toUpperCase();
  const studentFontSize = studentDisplay.length > 32 ? 22 : 27;
  drawCentered(
    studentDisplay,
    height - 290,
    studentFontSize,
    fontSerifBold,
    rgb(0.118, 0.227, 0.541)
  );

  if (cert.studentNumber) {
    drawCentered(
      `Estudante N.º ${cert.studentNumber}`,
      height - 314,
      10.5,
      fontMono,
      rgb(0.35, 0.35, 0.38)
    );
  }

  const bodyText = `participou com êxito em "${cert.eventTitle}",`;
  drawCentered(bodyText, height - 352, 13.5, fontSans, rgb(0.15, 0.15, 0.18));

  const subBody = cert.workloadHours
    ? `realizado pela AEUR Campus Nacala, com carga horária registada de ${cert.workloadHours}.`
    : 'realizado sob coordenação da Associação dos Estudantes – Campus Nacala.';
  drawCentered(subBody, height - 374, 12.5, fontSans, rgb(0.22, 0.22, 0.25));

  drawCentered(
    `Nacala-Porto, ${cert.issueDate}`,
    height - 418,
    11.5,
    fontSerifItalic,
    rgb(0.3, 0.3, 0.34)
  );

  // Signature lines
  page.drawLine({
    start: { x: 110, y: 118 },
    end: { x: 320, y: 118 },
    thickness: 0.9,
    color: rgb(0.35, 0.35, 0.38),
  });
  page.drawText('Coordenação Geral · AEUR Nacala', {
    x: 132,
    y: 102,
    size: 10,
    font: fontSansBold,
    color: rgb(0.22, 0.22, 0.25),
  });

  page.drawLine({
    start: { x: width - 320, y: 118 },
    end: { x: width - 110, y: 118 },
    thickness: 0.9,
    color: rgb(0.35, 0.35, 0.38),
  });
  page.drawText('Secretaria de Registo e Certificação', {
    x: width - 304,
    y: 102,
    size: 10,
    font: fontSansBold,
    color: rgb(0.22, 0.22, 0.25),
  });

  // Verification seal footer
  page.drawRectangle({
    x: 54,
    y: 48,
    width: width - 108,
    height: 30,
    color: rgb(0.94, 0.925, 0.895),
  });
  page.drawText(`CÓDIGO DE VERIFICAÇÃO: ${cert.verificationCode}`, {
    x: 70,
    y: 59,
    size: 10,
    font: fontMono,
    color: rgb(0.118, 0.227, 0.541),
  });
  page.drawText('REPOSITÓRIO DIGITAL AEUR CAMPUS NACALA', {
    x: width - 310,
    y: 59,
    size: 9,
    font: fontSansBold,
    color: rgb(0.4, 0.38, 0.36),
  });

  const pdfBytes = await pdfDoc.save();
  return new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
}

export async function generateDocxCertificateBlob(
  cert: Pick<
    CertificateRecord,
    | 'studentName'
    | 'studentNumber'
    | 'verificationCode'
    | 'categoryCode'
    | 'categoryName'
    | 'eventTitle'
    | 'issueDate'
    | 'workloadHours'
  >,
  templateDocxBytes?: ArrayBuffer
): Promise<Blob> {
  if (templateDocxBytes) {
    const zip = new PizZip(templateDocxBytes);
    const doc = new Docxtemplater(zip, {
      paragraphLoop: true,
      linebreaks: true,
    });
    doc.render({
      NOME: cert.studentName,
      NOME_COMPLETO: cert.studentName,
      CODIGO: cert.verificationCode,
      CODIGO_VERIFICACAO: cert.verificationCode,
      NUMERO_ESTUDANTE: cert.studentNumber || 'N/A',
      EVENTO: cert.eventTitle,
      CATEGORIA: cert.categoryName || getCategoryTitle(cert.categoryCode),
      DATA: cert.issueDate,
      CARGA_HORARIA: cert.workloadHours || '',
    });
    return doc.getZip().generate({
      type: 'blob',
      mimeType:
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
  }

  const wordDoc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: 'ASSOCIAÇÃO DOS ESTUDANTES – CAMPUS NACALA',
                bold: true,
                size: 28,
                color: '1E3A8A',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 360 },
            border: {
              bottom: {
                color: '854D0E',
                space: 8,
                style: BorderStyle.SINGLE,
                size: 12,
              },
            },
            children: [
              new TextRun({
                text: 'REPOSITÓRIO DIGITAL · CERTIFICADO OFICIAL',
                size: 20,
                color: '57534E',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 240, after: 120 },
            children: [
              new TextRun({
                text: `${cert.categoryCode} · ${cert.categoryName || getCategoryTitle(cert.categoryCode)}`,
                bold: true,
                size: 22,
                color: '854D0E',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 240, after: 200 },
            children: [
              new TextRun({
                text: 'Certificamos que',
                italics: true,
                size: 26,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 140 },
            children: [
              new TextRun({
                text: cert.studentName.toUpperCase(),
                bold: true,
                size: 40,
                color: '1E3A8A',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 320 },
            children: [
              new TextRun({
                text: cert.studentNumber
                  ? `Número de Estudante: ${cert.studentNumber}`
                  : '',
                size: 20,
                color: '57534E',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 280 },
            children: [
              new TextRun({
                text: `participou activamente em "${cert.eventTitle}"`,
                size: 26,
              }),
              new TextRun({
                text: cert.workloadHours
                  ? `, com carga horária de ${cert.workloadHours}.`
                  : ', organizado pela Associação dos Estudantes – Campus Nacala.',
                size: 26,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 300, after: 480 },
            children: [
              new TextRun({
                text: `Nacala-Porto, ${cert.issueDate}`,
                italics: true,
                size: 22,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            border: {
              top: {
                color: 'D6D3CD',
                space: 8,
                style: BorderStyle.SINGLE,
                size: 6,
              },
            },
            children: [
              new TextRun({
                text: `Código de Verificação: ${cert.verificationCode}`,
                bold: true,
                size: 20,
                color: '1E3A8A',
              }),
            ],
          }),
        ],
      },
    ],
  });

  return Packer.toBlob(wordDoc);
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function normalizeCategoryCode(raw: string): CategoryCode {
  const match = String(raw || '').trim().match(/0[0-7]/);
  if (match) return match[0] as CategoryCode;
  const lower = String(raw || '').toLowerCase();
  if (lower.includes('forma')) return '02';
  if (lower.includes('palestra') || lower.includes('semin')) return '03';
  if (lower.includes('volunt')) return '04';
  if (lower.includes('mér') || lower.includes('merit') || lower.includes('recon')) return '05';
  return '01';
}

export async function parseExcelParticipants(
  file: File
): Promise<ParsedParticipantRow[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];
  const worksheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
    defval: '',
  });

  const pick = (row: Record<string, unknown>, keys: string[]): string => {
    for (const [k, v] of Object.entries(row)) {
      const normalized = k.trim().toLowerCase();
      if (keys.some((target) => normalized.includes(target))) {
        return String(v ?? '').trim();
      }
    }
    return '';
  };

  return rows
    .map((row) => {
      const studentName = pick(row, ['nome', 'name', 'participante', 'estudante']);
      if (!studentName) return null;
      return {
        studentName,
        studentNumber: pick(row, ['numero', 'número', 'studentnumber', 'matricula', 'código']),
        phone: pick(row, ['telefone', 'whatsapp', 'phone', 'contacto', 'celular']),
        email: pick(row, ['email', 'e-mail', 'correio']),
        course: pick(row, ['curso', 'course', 'faculdade']),
        categoryCode: normalizeCategoryCode(
          pick(row, ['categoria', 'category', 'pasta'])
        ),
        eventTitle:
          pick(row, ['evento', 'event', 'atividade', 'actividade', 'curso_evento']) ||
          'Atividade Académica AEUR Campus Nacala',
        issueDate:
          pick(row, ['data', 'date', 'emissao', 'emissão']) ||
          new Date().toISOString().slice(0, 10),
        workloadHours: pick(row, ['carga', 'horas', 'hours', 'duracao']),
      };
    })
    .filter((item): item is ParsedParticipantRow => item !== null);
}

export function downloadExcelSampleTemplate(): void {
  const sampleRows = [
    {
      'Nome Completo': 'Amina Hassane Mussa',
      'Numero de Estudante': '20240148',
      Telefone: '+258841234567',
      Email: 'amina.mussa@estudante.unirovuma.ac.mz',
      Curso: 'Engenharia Informática',
      Categoria: '02',
      Evento: 'Workshop de Liderança e Gestão Académica',
      'Carga Horaria': '16 horas',
      Data: new Date().toISOString().slice(0, 10),
    },
    {
      'Nome Completo': 'Carlos Eduardo Nhampossa',
      'Numero de Estudante': '20230912',
      Telefone: '+258867778899',
      Email: 'carlos.nhampossa@estudante.unirovuma.ac.mz',
      Curso: 'Contabilidade e Auditoria',
      Categoria: '01',
      Evento: 'Jornadas Científicas do Campus Nacala',
      'Carga Horaria': '8 horas',
      Data: new Date().toISOString().slice(0, 10),
    },
  ];
  const sheet = XLSX.utils.json_to_sheet(sampleRows);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Participantes');
  XLSX.writeFile(book, 'Modelo_Base_Dados_AEUR_Nacala.xlsx');
}

export function generateRegisteredAccountsExcelBlob(
  accounts: Array<{
    id: string;
    username: string;
    fullName: string;
    course?: string;
    studentNumber: string;
    email?: string;
    accountType: string;
    authProtected: boolean;
    authMethod: string;
    linkedOnlineEmail?: string;
    onlineAuthStatus?: string;
    sentToAdminsAt: string;
    createdAt: string;
  }>,
  authorizedByName: string
): Blob {
  const rows = accounts.map((acc) => ({
    'ID Registo': acc.id,
    'Utilizador': acc.username,
    'Nome Completo': acc.fullName,
    'Curso': acc.course || '—',
    'N.º Estudante': acc.studentNumber || '—',
    'E-mail': acc.email || acc.linkedOnlineEmail || '—',
    'Google Associado': acc.linkedOnlineEmail || '—',
    'Tipo de Conta':
      acc.accountType === 'offline+online'
        ? 'Offline + Online Sincronizada'
        : acc.accountType === 'online'
          ? 'Online (Google)'
          : 'Offline (Local)',
    'Autorização campusnacalaaeur@gmail.com':
      acc.onlineAuthStatus === 'authorized_by_campus_email'
        ? 'Autorizado'
        : acc.onlineAuthStatus === 'rejected'
          ? 'Recusado'
          : acc.onlineAuthStatus === 'pending_campus_email_auth'
            ? 'Aguardando Autorização'
            : 'Apenas Offline',
    'Proteção Autenticação': acc.authProtected ? 'Ativa' : 'Padrão',
    'Enviado aos Admins': acc.sentToAdminsAt.slice(0, 19).replace('T', ' '),
    'Exportado por': authorizedByName,
  }));

  const sheet = XLSX.utils.json_to_sheet(rows);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Contas Registadas');
  const out = XLSX.write(book, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

