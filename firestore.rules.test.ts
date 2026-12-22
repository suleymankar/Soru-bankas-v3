/**
 * AkademikPusula — Firestore Security Rules Verification Matrix (Phase 0 Blueprint)
 *
 * Documents executable rule expectations for all 14 collections and the Dirty Dozen
 * adversarial attack scenarios verified during the security audit.
 */

export interface SecurityTestCase {
  id: string;
  collection: string;
  actor: 'anonymous' | 'unverified_user' | 'student_a' | 'student_b' | 'moderator' | 'admin';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'ALLOW' | 'DENY';
  scenario: string;
}

export const FIRESTORE_SECURITY_TEST_CASES: SecurityTestCase[] = [
  // Default deny & authentication checks
  {
    id: 'SEC-01',
    collection: '/questions/{questionId}',
    actor: 'anonymous',
    operation: 'get',
    expected: 'DENY',
    scenario: 'Unauthenticated client attempts to read active question.',
  },
  {
    id: 'SEC-02',
    collection: '/questions/{questionId}',
    actor: 'unverified_user',
    operation: 'create',
    expected: 'DENY',
    scenario: 'Unverified account spoofing admin email attempts to create a question.',
  },

  // PII Isolation & Privilege Escalation
  {
    id: 'SEC-03',
    collection: '/users/{userId}',
    actor: 'student_a',
    operation: 'list',
    expected: 'DENY',
    scenario: 'Student attempts blanket collection list on /users to harvest emails.',
  },
  {
    id: 'SEC-04',
    collection: '/users/{userId}',
    actor: 'student_a',
    operation: 'get',
    expected: 'DENY',
    scenario: 'Student A attempts to read Student B user document.',
  },
  {
    id: 'SEC-05',
    collection: '/users/{userId}',
    actor: 'student_a',
    operation: 'update',
    expected: 'DENY',
    scenario: 'Student A attempts privilege escalation setting role=admin or tier=premium.',
  },
  {
    id: 'SEC-06',
    collection: '/users/{userId}',
    actor: 'student_a',
    operation: 'update',
    expected: 'DENY',
    scenario: 'Student A attempts shadow update injecting unknown field isSuperAdmin=true.',
  },
  {
    id: 'SEC-07',
    collection: '/users/{userId}',
    actor: 'student_a',
    operation: 'update',
    expected: 'DENY',
    scenario: 'Flagged student attempts to clear forceRename=false without changing username.',
  },
  {
    id: 'SEC-08',
    collection: '/users/{userId}',
    actor: 'student_a',
    operation: 'update',
    expected: 'ALLOW',
    scenario: 'Student A updates own selectedPalette, studyPrefs, and updatedAt==request.time.',
  },

  // Questions & Retired Isolation
  {
    id: 'SEC-09',
    collection: '/questions/{questionId}',
    actor: 'student_a',
    operation: 'get',
    expected: 'DENY',
    scenario: 'Student reads retired question mikro-0012.',
  },
  {
    id: 'SEC-10',
    collection: '/questions/{questionId}',
    actor: 'student_a',
    operation: 'get',
    expected: 'ALLOW',
    scenario: 'Student reads active question mikro-0001.',
  },
  {
    id: 'SEC-11',
    collection: '/questions/{questionId}',
    actor: 'admin',
    operation: 'create',
    expected: 'DENY',
    scenario: 'Admin attempts to create question with <script> inside svgChart.',
  },
  {
    id: 'SEC-12',
    collection: '/questions/{questionId}',
    actor: 'admin',
    operation: 'create',
    expected: 'ALLOW',
    scenario: 'Bootstrapped verified admin creates valid question with request.time timestamps.',
  },

  // Telemetry & Leaderboard Anti-Poisoning
  {
    id: 'SEC-13',
    collection: '/telemetry/{questionId}',
    actor: 'student_a',
    operation: 'update',
    expected: 'DENY',
    scenario: 'Student attempts to reset totalAttempts downward.',
  },
  {
    id: 'SEC-14',
    collection: '/telemetry/{questionId}',
    actor: 'student_a',
    operation: 'update',
    expected: 'ALLOW',
    scenario: 'Verified student increments totalAttempts by +1 with matching correct/wrong sum.',
  },
  {
    id: 'SEC-15',
    collection: '/leaderboard/{entryId}',
    actor: 'student_a',
    operation: 'update',
    expected: 'DENY',
    scenario: 'Student attempts score poisoning jumping weeklyScore by +5000 in one write.',
  },
  {
    id: 'SEC-16',
    collection: '/leaderboard/{entryId}',
    actor: 'student_a',
    operation: 'update',
    expected: 'ALLOW',
    scenario: 'Student updates own leaderboard entry within valid score delta and accuracy 0..100.',
  },

  // Support Tickets & Feedbacks
  {
    id: 'SEC-17',
    collection: '/supportTickets/{ticketId}',
    actor: 'student_b',
    operation: 'get',
    expected: 'DENY',
    scenario: 'Student B attempts to read Student A support ticket.',
  },
  {
    id: 'SEC-18',
    collection: '/supportTickets/{ticketId}',
    actor: 'student_a',
    operation: 'update',
    expected: 'DENY',
    scenario: 'Student A attempts to self-escalate own ticket setting escalatedToAdmin=true.',
  },
  {
    id: 'SEC-19',
    collection: '/supportTickets/{ticketId}',
    actor: 'moderator',
    operation: 'update',
    expected: 'ALLOW',
    scenario: 'Verified moderator replies and updates ticket status or escalates to admin.',
  },

  // Immutable Audit Logs
  {
    id: 'SEC-20',
    collection: '/auditLogs/{logId}',
    actor: 'admin',
    operation: 'delete',
    expected: 'DENY',
    scenario: 'Admin attempts to delete immutable audit log record.',
  },
  {
    id: 'SEC-21',
    collection: '/auditLogs/{logId}',
    actor: 'admin',
    operation: 'create',
    expected: 'ALLOW',
    scenario: 'Verified admin appends audit log entry with actorUid==auth.uid and createdAt==request.time.',
  },
];
