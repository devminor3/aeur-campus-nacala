import {
  CategoryCode,
  DocumentVisibility,
  DriveFileItem,
  REPOSITORY_CATEGORIES,
  ROOT_DRIVE_FOLDER_ID,
} from '../types/repository';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

export interface DriveSubfolderMap {
  [categoryCode: string]: DriveFileItem;
}

export function inferCategoryFromName(name: string): CategoryCode | undefined {
  const match = name.trim().match(/^(0[0-7])\b/);
  if (match) {
    return match[1] as CategoryCode;
  }
  return undefined;
}

export async function verifyDriveFolderAccess(
  accessToken: string,
  folderId: string = ROOT_DRIVE_FOLDER_ID
): Promise<DriveFileItem> {
  const fields = 'id,name,mimeType,webViewLink';
  const res = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(folderId)}?fields=${encodeURIComponent(fields)}&supportsAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Erro ao acessar pasta do Google Drive (${res.status}): ${body}`);
  }
  return res.json();
}

export async function listDriveSubfolders(
  accessToken: string,
  rootFolderId: string = ROOT_DRIVE_FOLDER_ID
): Promise<DriveSubfolderMap> {
  const q = `'${rootFolderId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const params = new URLSearchParams({
    q,
    fields: 'files(id,name,mimeType,webViewLink,modifiedTime,parents)',
    pageSize: '50',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  const res = await fetch(`${DRIVE_API_BASE}/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Falha ao listar subpastas do Drive (${res.status}): ${body}`);
  }
  const data = (await res.json()) as { files?: DriveFileItem[] };
  const map: DriveSubfolderMap = {};
  for (const folder of data.files ?? []) {
    const cat = inferCategoryFromName(folder.name);
    if (cat) {
      map[cat] = { ...folder, categoryCode: cat };
    }
  }
  return map;
}

export async function listDriveFilesInFolder(
  accessToken: string,
  folderId: string,
  categoryCode?: CategoryCode
): Promise<DriveFileItem[]> {
  const q = `'${folderId}' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder'`;
  const params = new URLSearchParams({
    q,
    fields:
      'files(id,name,mimeType,size,modifiedTime,webViewLink,webContentLink,parents)',
    orderBy: 'modifiedTime desc',
    pageSize: '100',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  const res = await fetch(`${DRIVE_API_BASE}/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Falha ao listar arquivos no Drive (${res.status}): ${body}`);
  }
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return (data.files ?? []).map((f) => ({ ...f, categoryCode }));
}

export async function listAllRepositoryDriveFiles(
  accessToken: string,
  rootFolderId: string = ROOT_DRIVE_FOLDER_ID
): Promise<{ subfolders: DriveSubfolderMap; files: DriveFileItem[] }> {
  const subfolders = await listDriveSubfolders(accessToken, rootFolderId);
  const rootFiles = await listDriveFilesInFolder(accessToken, rootFolderId);

  const subfolderPromises = Object.entries(subfolders).map(([code, folder]) =>
    listDriveFilesInFolder(accessToken, folder.id, code as CategoryCode)
  );
  const subfolderResults = await Promise.all(subfolderPromises);

  const allFiles = [...rootFiles, ...subfolderResults.flat()];
  const seen = new Set<string>();
  const uniqueFiles = allFiles.filter((file) => {
    if (seen.has(file.id)) return false;
    seen.add(file.id);
    return true;
  });

  return { subfolders, files: uniqueFiles };
}

export async function ensureCategorySubfolder(
  accessToken: string,
  categoryCode: CategoryCode,
  rootFolderId: string = ROOT_DRIVE_FOLDER_ID
): Promise<string> {
  const subfolders = await listDriveSubfolders(accessToken, rootFolderId);
  if (subfolders[categoryCode]) {
    return subfolders[categoryCode].id;
  }

  const category = REPOSITORY_CATEGORIES.find((c) => c.code === categoryCode);
  const folderName = category ? category.title : `${categoryCode} DOCUMENTOS`;

  const res = await fetch(`${DRIVE_API_BASE}/files?supportsAllDrives=true`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [rootFolderId],
    }),
  });

  if (!res.ok) {
    return rootFolderId;
  }
  const created = (await res.json()) as { id: string };
  return created.id || rootFolderId;
}

export async function uploadFileToDrive(
  accessToken: string,
  blob: Blob,
  fileName: string,
  mimeType: string,
  categoryCode: CategoryCode,
  rootFolderId: string = ROOT_DRIVE_FOLDER_ID
): Promise<DriveFileItem> {
  const parentFolderId = await ensureCategorySubfolder(
    accessToken,
    categoryCode,
    rootFolderId
  );

  const metadata = {
    name: fileName,
    parents: [parentFolderId],
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  form.append('file', blob, fileName);

  const params = new URLSearchParams({
    uploadType: 'multipart',
    fields: 'id,name,mimeType,size,modifiedTime,webViewLink,webContentLink,parents',
    supportsAllDrives: 'true',
  });

  const res = await fetch(`${DRIVE_UPLOAD_BASE}/files?${params.toString()}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body: form,
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Falha ao enviar arquivo para o Drive (${res.status}): ${body}`);
  }
  const created = (await res.json()) as DriveFileItem;
  return { ...created, categoryCode };
}

export async function downloadDriveFileBlob(
  accessToken: string,
  fileId: string,
  mimeType: string,
  fileName: string
): Promise<void> {
  let url = `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
  let targetName = fileName;

  if (mimeType === 'application/vnd.google-apps.document') {
    url = `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent(
      'application/pdf'
    )}`;
    if (!targetName.toLowerCase().endsWith('.pdf')) {
      targetName = `${targetName}.pdf`;
    }
  } else if (mimeType === 'application/vnd.google-apps.spreadsheet') {
    url = `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    )}`;
    if (!targetName.toLowerCase().endsWith('.xlsx')) {
      targetName = `${targetName}.xlsx`;
    }
  }

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Falha ao transferir arquivo do Drive (${res.status}): ${body}`);
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = targetName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function fetchDriveFileArrayBuffer(
  accessToken: string,
  fileId: string
): Promise<ArrayBuffer> {
  const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Falha ao ler modelo do Drive (${res.status})`);
  }
  return res.arrayBuffer();
}

export async function updateDriveFileSharing(
  accessToken: string,
  fileId: string,
  visibility: DocumentVisibility,
  allowedEmails: string[]
): Promise<void> {
  if (visibility === 'public') {
    const res = await fetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/permissions?supportsAllDrives=true`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          role: 'reader',
          type: 'anyone',
        }),
      }
    );
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Erro ao atualizar permissão pública no Drive: ${text}`);
    }
    return;
  }

  for (const email of allowedEmails) {
    const trimmed = email.trim();
    if (!trimmed) continue;
    await fetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/permissions?supportsAllDrives=true&sendNotificationEmail=false`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          role: 'reader',
          type: 'user',
          emailAddress: trimmed,
        }),
      }
    );
  }
}

export async function deleteDriveFile(
  accessToken: string,
  fileId: string
): Promise<void> {
  const res = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok && res.status !== 204) {
    const body = await res.text();
    throw new Error(`Erro ao excluir arquivo do Drive (${res.status}): ${body}`);
  }
}

export function formatDriveFileTypeLabel(mimeType: string, fileName: string): string {
  const lower = fileName.toLowerCase();
  if (mimeType === 'application/pdf' || lower.endsWith('.pdf')) return 'PDF';
  if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mimeType === 'application/msword' ||
    lower.endsWith('.docx') ||
    lower.endsWith('.doc')
  ) {
    return 'Word (.docx)';
  }
  if (mimeType === 'application/vnd.google-apps.document') return 'Google Docs';
  if (mimeType === 'application/vnd.google-apps.spreadsheet' || lower.endsWith('.xlsx')) {
    return 'Excel';
  }
  return 'Documento';
}
