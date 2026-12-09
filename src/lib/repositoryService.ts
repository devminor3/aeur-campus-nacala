import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import {
  AccessLogRecord,
  CategoryCode,
  CertificateRecord,
  CertificateTemplateRecord,
  DocumentPermissionRecord,
  DocumentVisibility,
  EmissionStatus,
  LogActionType,
  REPOSITORY_CATEGORIES,
  RepositoryDocRecord,
  StudentRecord,
  UserProfileRecord,
} from '../types/repository';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

function clamp(str: string | undefined, max: number): string {
  return (str ?? '').trim().slice(0, max);
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function getCategoryName(code: CategoryCode): string {
  return (
    REPOSITORY_CATEGORIES.find((c) => c.code === code)?.shortTitle ??
    'Repositório Digital'
  );
}

// --- Audit Logging ---
export async function logAccessEvent(params: {
  action: LogActionType;
  targetType: AccessLogRecord['targetType'];
  targetId?: string;
  targetLabel: string;
  categoryCode?: string;
  details?: string;
}): Promise<void> {
  const user = auth.currentUser;
  const logId = makeDocId('log');
  const payload: Record<string, unknown> = {
    action: params.action,
    actorUid: user ? user.uid : 'guest',
    targetType: params.targetType,
    targetLabel: clamp(params.targetLabel, 200) || 'Evento',
    createdAt: serverTimestamp(),
  };

  if (user?.email) payload.actorEmail = clamp(user.email, 254);
  if (user?.displayName) payload.actorName = clamp(user.displayName, 120);
  if (params.targetId) payload.targetId = clamp(params.targetId, 128);
  if (params.categoryCode) payload.categoryCode = clamp(params.categoryCode, 8);
  if (params.details) payload.details = clamp(params.details, 400);

  try {
    await setDoc(doc(db, 'access_logs', logId), payload);
  } catch {
    // Non-blocking audit log fallback if unauthenticated verification
  }
}

export function subscribeAccessLogs(
  onData: (logs: AccessLogRecord[]) => void,
  onError?: (err: unknown) => void
) {
  const path = 'access_logs';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AccessLogRecord, 'id'>) }))
      );
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

// --- User Profile & Avatar ---
export async function fetchUserProfile(uid: string): Promise<UserProfileRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as UserProfileRecord;
  } catch (error) {
    console.warn('Perfil Firestore indisponível:', error);
    return null;
  }
}

export async function saveUserProfile(
  user: User,
  updates: {
    displayName: string;
    course?: string;
    studentNumber?: string;
    avatarDataUrl?: string;
  }
): Promise<void> {
  try {
    const ref = doc(db, 'users', user.uid);
    const existing = await getDoc(ref);
    const displayName = clamp(updates.displayName || user.displayName || 'Estudante', 120);
    const studentNumber = clamp(updates.studentNumber, 40);
    const course = clamp(updates.course, 140);

    if (!existing.exists()) {
      const payload: Record<string, unknown> = {
        uid: user.uid,
        displayName,
        email: clamp(user.email || '', 254),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (course) payload.course = course;
      if (studentNumber) payload.studentNumber = studentNumber;
      if (updates.avatarDataUrl) payload.avatarDataUrl = updates.avatarDataUrl.slice(0, 160000);
      await setDoc(ref, payload);
    } else {
      const payload: Record<string, unknown> = {
        displayName,
        updatedAt: serverTimestamp(),
      };
      if (updates.course !== undefined) payload.course = course;
      if (updates.studentNumber !== undefined) payload.studentNumber = studentNumber;
      if (updates.avatarDataUrl !== undefined) {
        payload.avatarDataUrl = updates.avatarDataUrl.slice(0, 160000);
      }
      await updateDoc(ref, payload);
    }
  } catch (error) {
    console.warn('Aviso ao sincronizar perfil Firestore:', error);
  }
}

export async function compressAvatarFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagem inválido.'));
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Contexto gráfico indisponível.'));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        if (dataUrl.length > 155000) {
          resolve(canvas.toDataURL('image/jpeg', 0.55));
        } else {
          resolve(dataUrl);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

// --- Certificates Verification & Management ---
export function subscribePublicCertificates(
  onData: (certs: CertificateRecord[]) => void,
  onError?: (err: unknown) => void
) {
  const path = 'certificates';
  const q = query(
    collection(db, path),
    where('isPublic', '==', true),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CertificateRecord, 'id'>),
      }));
      list.sort((a, b) => (b.issueDate || '').localeCompare(a.issueDate || ''));
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function searchCertificatesInFirestore(
  term: string
): Promise<CertificateRecord[]> {
  const path = 'certificates';
  const cleaned = term.trim();
  if (!cleaned) return [];
  try {
    const codeUpper = cleaned.toUpperCase();
    const byCodeQ = query(
      collection(db, path),
      where('isPublic', '==', true),
      where('verificationCode', '==', codeUpper),
      limit(10)
    );
    const codeSnap = await getDocs(byCodeQ);
    if (!codeSnap.empty) {
      return codeSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CertificateRecord, 'id'>),
      }));
    }

    const allPublicQ = query(
      collection(db, path),
      where('isPublic', '==', true),
      limit(200)
    );
    const allSnap = await getDocs(allPublicQ);
    const lowerTerm = cleaned.toLowerCase();
    return allSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CertificateRecord, 'id'>) }))
      .filter(
        (c) =>
          c.studentNameLower.includes(lowerTerm) ||
          c.verificationCode.toLowerCase().includes(lowerTerm) ||
          (c.studentNumber ?? '').toLowerCase().includes(lowerTerm)
      );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCertificateRecord(
  input: Omit<CertificateRecord, 'id' | 'createdBy' | 'createdAt' | 'updatedAt' | 'studentNameLower'>
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Autenticação administrativa necessária.');
  const certId = input.verificationCode.replace(/[^a-zA-Z0-9_-]/g, '');
  const path = `certificates/${certId}`;
  try {
    const payload: Record<string, unknown> = {
      verificationCode: clamp(input.verificationCode.toUpperCase(), 48),
      studentName: clamp(input.studentName, 150),
      studentNameLower: clamp(input.studentName.toLowerCase(), 150),
      categoryCode: input.categoryCode,
      categoryName: clamp(input.categoryName || getCategoryName(input.categoryCode), 120),
      eventTitle: clamp(input.eventTitle, 200),
      issueDate: clamp(input.issueDate, 32),
      status: input.status,
      fileType: input.fileType,
      isPublic: input.isPublic,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.studentNumber) payload.studentNumber = clamp(input.studentNumber, 40);
    if (input.driveFileId) payload.driveFileId = clamp(input.driveFileId, 128);
    if (input.driveWebViewLink) payload.driveWebViewLink = clamp(input.driveWebViewLink, 500);
    if (input.driveDownloadLink) payload.driveDownloadLink = clamp(input.driveDownloadLink, 500);
    if (input.templateName) payload.templateName = clamp(input.templateName, 150);
    if (input.workloadHours) payload.workloadHours = clamp(input.workloadHours, 32);

    await setDoc(doc(db, 'certificates', certId), payload);
    return certId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCertificateStatus(
  certId: string,
  status: EmissionStatus
): Promise<void> {
  const path = `certificates/${certId}`;
  try {
    await updateDoc(doc(db, 'certificates', certId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Students Registry (Admin Real-Time Management) ---
export function subscribeStudents(
  onData: (students: StudentRecord[]) => void,
  onError?: (err: unknown) => void
) {
  const path = 'students';
  const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudentRecord, 'id'>) }))
      );
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function upsertStudentRecord(
  input: Omit<StudentRecord, 'id' | 'updatedBy' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Autenticação necessária.');
  const studentId = existingId || makeDocId('std');
  const path = `students/${studentId}`;
  try {
    const payload: Record<string, unknown> = {
      studentNumber: clamp(input.studentNumber, 40),
      fullName: clamp(input.fullName, 150),
      categoryCode: input.categoryCode,
      eventTitle: clamp(input.eventTitle, 200),
      emissionStatus: input.emissionStatus,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    };
    if (input.phone) payload.phone = clamp(input.phone, 32);
    if (input.email) payload.email = clamp(input.email, 254);
    if (input.course) payload.course = clamp(input.course, 120);
    if (input.verificationCode) payload.verificationCode = clamp(input.verificationCode, 48);
    if (input.notes) payload.notes = clamp(input.notes, 500);

    if (existingId) {
      await updateDoc(doc(db, 'students', studentId), payload);
    } else {
      payload.createdAt = serverTimestamp();
      await setDoc(doc(db, 'students', studentId), payload);
    }

    // Sync public verification status if verificationCode exists
    if (input.verificationCode) {
      const certId = input.verificationCode.replace(/[^a-zA-Z0-9_-]/g, '');
      const certRef = doc(db, 'certificates', certId);
      const certSnap = await getDoc(certRef);
      if (certSnap.exists()) {
        await updateDoc(certRef, {
          status: input.emissionStatus,
          updatedAt: serverTimestamp(),
        });
      }
    }

    return studentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateStudentEmissionStatus(
  student: StudentRecord,
  newStatus: EmissionStatus
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Autenticação necessária.');
  const path = `students/${student.id}`;
  try {
    await updateDoc(doc(db, 'students', student.id), {
      emissionStatus: newStatus,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });

    if (student.verificationCode) {
      const certId = student.verificationCode.replace(/[^a-zA-Z0-9_-]/g, '');
      const certRef = doc(db, 'certificates', certId);
      const certSnap = await getDoc(certRef);
      if (certSnap.exists()) {
        await updateDoc(certRef, {
          status: newStatus,
          updatedAt: serverTimestamp(),
        });
      }
    }

    await logAccessEvent({
      action: 'status_update',
      targetType: 'student',
      targetId: student.id,
      targetLabel: `${student.fullName} (${student.studentNumber})`,
      categoryCode: student.categoryCode,
      details: `Status atualizado para "${newStatus}"`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStudentRecord(studentId: string): Promise<void> {
  const path = `students/${studentId}`;
  try {
    await deleteDoc(doc(db, 'students', studentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Repository Documents & Permissions ---
export function subscribeRepositoryDocs(
  isSignedIn: boolean,
  isAdmin: boolean,
  onData: (docs: RepositoryDocRecord[]) => void,
  onError?: (err: unknown) => void
) {
  const path = 'repository_docs';
  const q = isAdmin
    ? query(collection(db, path), orderBy('updatedAt', 'desc'), limit(200))
    : isSignedIn
      ? query(
          collection(db, path),
          where('visibility', 'in', ['public', 'authenticated']),
          limit(150)
        )
      : query(
          collection(db, path),
          where('visibility', '==', 'public'),
          limit(150)
        );

  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<RepositoryDocRecord, 'id'>),
        }))
      );
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createRepositoryDoc(
  input: Omit<RepositoryDocRecord, 'id' | 'uploadedBy' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Autenticação necessária.');
  const docId = makeDocId('doc');
  const path = `repository_docs/${docId}`;
  try {
    const payload: Record<string, unknown> = {
      title: clamp(input.title, 200),
      categoryCode: input.categoryCode,
      fileType: input.fileType,
      fileName: clamp(input.fileName, 200),
      visibility: input.visibility,
      allowDownload: input.allowDownload,
      uploadedBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.description) payload.description = clamp(input.description, 500);
    if (input.driveFileId) payload.driveFileId = clamp(input.driveFileId, 128);
    if (input.driveFolderId) payload.driveFolderId = clamp(input.driveFolderId, 128);
    if (input.driveWebViewLink) payload.driveWebViewLink = clamp(input.driveWebViewLink, 500);
    if (input.driveDownloadLink) payload.driveDownloadLink = clamp(input.driveDownloadLink, 500);

    await setDoc(doc(db, 'repository_docs', docId), payload);

    // Mirror permission record
    await setDoc(doc(db, 'document_permissions', docId), {
      docId,
      docTitle: clamp(input.title, 200),
      ...(input.driveFileId ? { driveFileId: clamp(input.driveFileId, 128) } : {}),
      visibility: input.visibility,
      allowDownload: input.allowDownload,
      allowedEmails: [],
      updatedBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteRepositoryDoc(docId: string): Promise<void> {
  const path = `repository_docs/${docId}`;
  try {
    await deleteDoc(doc(db, 'repository_docs', docId));
    await deleteDoc(doc(db, 'document_permissions', docId)).catch(() => undefined);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeDocumentPermissions(
  onData: (perms: DocumentPermissionRecord[]) => void,
  onError?: (err: unknown) => void
) {
  const path = 'document_permissions';
  const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DocumentPermissionRecord, 'id'>),
        }))
      );
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function updateDocumentPermissionPolicy(params: {
  docId: string;
  docTitle: string;
  driveFileId?: string;
  visibility: DocumentVisibility;
  allowDownload: boolean;
  allowedEmails: string[];
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Autenticação necessária.');
  const path = `document_permissions/${params.docId}`;
  try {
    const cleanEmails = params.allowedEmails
      .map((e) => e.trim())
      .filter(Boolean)
      .slice(0, 20);

    const permRef = doc(db, 'document_permissions', params.docId);
    const existingPerm = await getDoc(permRef);
    const permPayload: Record<string, unknown> = {
      docId: clamp(params.docId, 128),
      docTitle: clamp(params.docTitle, 200),
      visibility: params.visibility,
      allowDownload: params.allowDownload,
      allowedEmails: cleanEmails,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    };
    if (params.driveFileId) permPayload.driveFileId = clamp(params.driveFileId, 128);

    if (existingPerm.exists()) {
      await updateDoc(permRef, permPayload);
    } else {
      permPayload.createdAt = serverTimestamp();
      await setDoc(permRef, permPayload);
    }

    const repoRef = doc(db, 'repository_docs', params.docId);
    const repoSnap = await getDoc(repoRef);
    if (repoSnap.exists()) {
      await updateDoc(repoRef, {
        visibility: params.visibility,
        allowDownload: params.allowDownload,
        updatedAt: serverTimestamp(),
      });
    }

    await logAccessEvent({
      action: 'permission_change',
      targetType: 'permission',
      targetId: params.docId,
      targetLabel: params.docTitle,
      details: `Visibilidade: ${params.visibility} · Download: ${params.allowDownload ? 'Permitido' : 'Bloqueado'}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Templates ---
export function subscribeTemplates(
  onData: (templates: CertificateTemplateRecord[]) => void,
  onError?: (err: unknown) => void
) {
  const path = 'templates';
  const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CertificateTemplateRecord, 'id'>),
        }))
      );
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createCertificateTemplateRecord(
  input: Omit<CertificateTemplateRecord, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Autenticação necessária.');
  const tplId = makeDocId('tpl');
  const path = `templates/${tplId}`;
  try {
    const payload: Record<string, unknown> = {
      name: clamp(input.name, 150),
      categoryCode: input.categoryCode,
      format: input.format,
      placeholders: input.placeholders.slice(0, 15),
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.driveFileId) payload.driveFileId = clamp(input.driveFileId, 128);
    if (input.driveWebViewLink) payload.driveWebViewLink = clamp(input.driveWebViewLink, 500);

    await setDoc(doc(db, 'templates', tplId), payload);
    return tplId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteTemplateRecord(templateId: string): Promise<void> {
  const path = `templates/${templateId}`;
  try {
    await deleteDoc(doc(db, 'templates', templateId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
