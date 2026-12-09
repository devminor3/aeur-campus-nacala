/**
 * Firestore Security Rules Adversarial Specification ("Dirty Dozen")
 * Reference test suite documenting expected PERMISSION_DENIED outcomes.
 */

export interface SecurityTestCase {
  id: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  description: string;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 'DD-01',
    collection: 'admins',
    operation: 'create',
    description: 'Non-admin user attempts self-promotion into /admins/{uid}',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    collection: 'certificates',
    operation: 'create',
    description: 'Unverified email spoofing admin address attempts certificate write',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    collection: 'students',
    operation: 'list',
    description: 'Authenticated student attempts blanket list on PII collection /students',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    collection: 'users',
    operation: 'get',
    description: 'User A attempts cross-account read on /users/userB',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    collection: 'users',
    operation: 'create',
    description: 'User injects shadow field (isAdmin: true) into profile payload',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    collection: 'certificates',
    operation: 'list',
    description: 'Unbounded query on /certificates without isPublic == true constraint',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    collection: 'access_logs',
    operation: 'delete',
    description: 'Attempt to delete or tamper with immutable audit log entry',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    collection: 'access_logs',
    operation: 'create',
    description: 'Client submits forged timestamp instead of server request.time',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    collection: 'certificates',
    operation: 'create',
    description: 'ID poisoning attack with invalid/oversized document ID',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    collection: 'users',
    operation: 'update',
    description: 'Oversized avatarDataUrl (>160KB) resource exhaustion attack',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    collection: 'repository_docs',
    operation: 'get',
    description: 'Non-admin attempts to read admin-restricted repository document',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    collection: 'access_logs',
    operation: 'create',
    description: 'Standard user attempts to forge certificate_issue log or another actorUid',
    expected: 'PERMISSION_DENIED',
  },
];
