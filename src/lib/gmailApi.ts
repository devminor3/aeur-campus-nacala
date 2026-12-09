import { CAMPUS_AUTHORIZATION_EMAIL, RegisteredAccountRecord } from '../types/repository';

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function encodeBase64Url(str: string): string {
  return encodeUtf8Base64(str)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function encodeRfc2047Subject(subject: string): string {
  return `=?UTF-8?B?${encodeUtf8Base64(subject)}?=`;
}

export async function sendGmailPlainEmail(
  accessToken: string,
  params: {
    to: string;
    subject: string;
    bodyText: string;
  }
): Promise<{ id: string }> {
  const rawMessage = [
    `To: ${params.to}`,
    `Subject: ${encodeRfc2047Subject(params.subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    encodeUtf8Base64(params.bodyText),
  ].join('\r\n');

  const res = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        raw: encodeBase64Url(rawMessage),
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Falha ao enviar e-mail pelo Gmail: ${errText}`);
  }

  return res.json();
}

export async function sendGmailEmailWithAttachment(
  accessToken: string,
  params: {
    to: string;
    subject: string;
    bodyText: string;
    fileName: string;
    mimeType: string;
    blob: Blob;
  }
): Promise<{ id: string }> {
  const boundary = `aeur_boundary_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const attachmentBase64 = await blobToBase64(params.blob);
  const foldedAttachment = attachmentBase64.replace(/.{1,76}/g, '$&\r\n').trim();

  const rawMessage = [
    `To: ${params.to}`,
    `Subject: ${encodeRfc2047Subject(params.subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    encodeUtf8Base64(params.bodyText),
    '',
    `--${boundary}`,
    `Content-Type: ${params.mimeType}; name="${params.fileName}"`,
    `Content-Disposition: attachment; filename="${params.fileName}"`,
    'Content-Transfer-Encoding: base64',
    '',
    foldedAttachment,
    `--${boundary}--`,
  ].join('\r\n');

  const res = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        raw: encodeBase64Url(rawMessage),
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Falha ao enviar anexo Excel pelo Gmail: ${errText}`);
  }

  return res.json();
}

export function buildMailtoHref(params: {
  to: string;
  cc?: string;
  subject: string;
  bodyText: string;
}): string {
  const queryParts: string[] = [];
  if (params.cc) {
    queryParts.push(`cc=${encodeURIComponent(params.cc)}`);
  }
  queryParts.push(`subject=${encodeURIComponent(params.subject)}`);
  queryParts.push(`body=${encodeURIComponent(params.bodyText)}`);
  return `mailto:${encodeURIComponent(params.to)}?${queryParts.join('&')}`;
}

export function buildStudentRegistrationEmail(acc: {
  fullName: string;
  course?: string;
  studentNumber: string;
  username: string;
  email?: string;
  linkedOnlineEmail?: string;
  onlineAuthStatus?: string;
}) {
  const isAuthorized = acc.onlineAuthStatus === 'authorized_by_campus_email';
  return {
    subject: isAuthorized
      ? 'AEUR Campus Nacala · Utilizador Cadastrado e Autorizado'
      : 'AEUR Campus Nacala · Utilizador Cadastrado (Autorização Pendente)',
    bodyText: [
      `Saudações Académicas, ${acc.fullName},`,
      '',
      isAuthorized
        ? `Confirmamos que o seu utilizador já foi cadastrado e autorizado por ${CAMPUS_AUTHORIZATION_EMAIL} no portal AEUR Campus Nacala – Repositório Digital.`
        : `O seu utilizador já foi cadastrado no portal AEUR Campus Nacala – Repositório Digital e foi enviado o pedido de autorização para ${CAMPUS_AUTHORIZATION_EMAIL}.`,
      '',
      'Dados da Conta:',
      `- Nome Completo: ${acc.fullName}`,
      `- Curso: ${acc.course || 'Não informado'}`,
      `- Número de Estudante: ${acc.studentNumber || '—'}`,
      `- ID de Utilizador: ${acc.username}`,
      `- Conta Google Associada: ${acc.linkedOnlineEmail || acc.email || '—'}`,
      '',
      isAuthorized
        ? `Estado: O usuário já foi cadastrado e autorizado por ${CAMPUS_AUTHORIZATION_EMAIL}.`
        : `Estado: Utilizador cadastrado · Aguarda autorização de ${CAMPUS_AUTHORIZATION_EMAIL}.`,
      '',
      'Associação dos Estudantes da Universidade Rovuma · Campus de Nacala',
    ].join('\n'),
  };
}

export function buildCampusAuthorizationRequestEmail(acc: {
  fullName: string;
  course?: string;
  studentNumber: string;
  username: string;
  email?: string;
  linkedOnlineEmail?: string;
}) {
  return {
    subject: `Pedido de Autorização Online · ${acc.fullName} (${acc.studentNumber || acc.username})`,
    bodyText: [
      `Solicitação de autorização de ligação online para ${CAMPUS_AUTHORIZATION_EMAIL}:`,
      '',
      `O utilizador abaixo sincronizou/registou a sua conta no portal AEUR Campus Nacala e solicita autorização oficial:`,
      `- Nome Completo: ${acc.fullName}`,
      `- Curso: ${acc.course || 'Não informado'}`,
      `- Número de Estudante: ${acc.studentNumber || '—'}`,
      `- ID de Utilizador: ${acc.username}`,
      `- E-mail de Registo: ${acc.email || '—'}`,
      `- Conta Google Associada: ${acc.linkedOnlineEmail || '—'}`,
      '',
      `Após aprovar, o sistema enviará ao e-mail do utilizador (${acc.email || acc.linkedOnlineEmail || 'estudante'}) a confirmação de que já foi cadastrado e autorizado por ${CAMPUS_AUTHORIZATION_EMAIL}.`,
    ].join('\n'),
  };
}

export function buildExcelDispatchEmail(accounts: RegisteredAccountRecord[]) {
  return {
    subject: `AEUR Campus Nacala · Lista em Excel de Utilizadores Cadastrados (${accounts.length})`,
    bodyText: [
      `Prezada Coordenação (${CAMPUS_AUTHORIZATION_EMAIL}),`,
      '',
      `Segue em anexo o ficheiro Excel (.xlsx) atualizado com todos os ${accounts.length} utilizador(es) cadastrados no portal AEUR Campus Nacala.`,
      '',
      'Campos incluídos: ID, Utilizador, Nome Completo, Curso, N.º de Estudante, E-mail, Conta Google Associada e Estado de Autorização.',
      '',
      'AEUR Campus Nacala – Repositório Digital',
    ].join('\n'),
  };
}
