# AkademikPusula Firestore Security Specification

## 1. Roles & Identity Trust Boundaries
- **Bootstrapped Admin**: `request.auth.token.email == 'SuleymanKar60@gmail.com' && request.auth.token.email_verified == true`.
- **Database Admin**: `exists(/databases/$(database)/documents/admins/$(request.auth.uid))` with verified email.
- **Database Moderator**: `exists(/databases/$(database)/documents/moderators/$(request.auth.uid))` with verified email.
- **Verified Student**: `request.auth != null && request.auth.token.email_verified == true`.
- **Unauthenticated / Unverified**: Denied all reads and writes (default deny catch-all).

## 2. Data Invariants by Collection
1. **`/admins/{userId}` & `/moderators/{userId}`**:
   - Only admins can list, create, update, or delete role assignments.
   - A signed-in user may `get` only their own doc (`isOwner(userId)`) to discover their effective role.
   - `userId` must match document ID; `createdAt == request.time`.
2. **`/platformConfig/{configId}` & `/catalog/{catalogId}`**:
   - Any authenticated user can read (`get`/`list`) to load active curriculum & policies.
   - Only admins can create, update, or delete; `updatedAt == request.time`.
   - `bannedWords` list bounded (`size() <= 500`); `exams`/`subjects`/`topics` bounded (`size() <= 200`).
3. **`/questions/{questionId}`**:
   - Students can `get`/`list` ONLY documents where `resource.data.status == 'active'`. Retired or flagged questions are invisible to students.
   - Moderators and admins can read all questions regardless of status.
   - Only admins can create, update, or delete questions.
   - `id` must match `questionId` and pattern `^[a-z0-9]+-[0-9]{4,}$`; `options` must contain exactly `A, B, C, D, E`; `svgChart` (if present) cannot contain `<script` or `javascript:` and max 20,000 chars.
4. **`/users/{userId}` (PII Isolation)**:
   - Strictly `isOwner(userId) || isAdmin()` for `get`; only `isAdmin()` for `list` (never blanket list!).
   - On create by non-admin: `role == 'student'`, `tier == 'free'`, `status == 'active'`, `forceRename == false`, `email == request.auth.token.email`, `createdAt == request.time`, `updatedAt == request.time`.
   - On update by owner: `affectedKeys().hasOnly(['username', 'selectedPalette', 'experienceMode', 'studyPrefs', 'gamification', 'forceRename', 'forceRenameReason', 'updatedAt'])`. Cannot modify `role`, `tier`, `status`, `email`, `userId`, or `createdAt`. Cannot clear `forceRename` unless `username != resource.data.username`.
   - Owner or admin may delete (Google Play permanent account deletion compliance).
5. **`/users/{userId}/questionProgress/{questionId}`, `/topicProgress/{topicId}`, `/dailyActivity/{dateKey}`**:
   - Strictly `isOwner(userId) || isAdmin()` for read and write.
   - All counters non-negative integers; `correctCount + wrongCount <= attempts` (or `== solvedCount`); `updatedAt == request.time`.
6. **`/telemetry/{questionId}`**:
   - Authenticated users can read.
   - Verified users can create initial telemetry (`totalAttempts >= 1`, `correctCount + wrongCount == totalAttempts`) or increment an existing doc by `+1` attempt (`request.resource.data.totalAttempts == resource.data.totalAttempts + 1`, `correctCount + wrongCount == totalAttempts`, `updatedAt == request.time`).
   - Admins have full write/delete control for calibration maintenance.
7. **`/feedbacks/{feedbackId}`**:
   - Verified user can create with `userId == request.auth.uid && status == 'open' && createdAt == request.time && updatedAt == request.time`.
   - Owner or moderator/admin can read (`get`/`list` scoped to `resource.data.userId == request.auth.uid || isModeratorOrAdmin()`).
   - Only moderator/admin can update `status` (`reviewed`, `resolved`); only admin or owner can delete.
8. **`/leaderboard/{entryId}` (Zero PII)**:
   - Authenticated users can read rankings (contains zero email or private fields).
   - Owner can create/update ONLY their own entry (`entryId == request.auth.uid + '_' + request.resource.data.examId`, `userId == request.auth.uid`).
   - Bounded scores (`0 <= accuracyPercent <= 100`, `weeklyScore <= resource.data.weeklyScore + 300` on owner update to block score poisoning).
9. **`/supportTickets/{ticketId}`**:
   - Owner or moderator/admin can read (`resource.data.userId == request.auth.uid || isModeratorOrAdmin()`).
   - Verified user creates with `userId == request.auth.uid`, `status == 'open'`, `escalatedToAdmin == false`, `messages.size() == 1`.
   - Owner updates can ONLY append 1 message (`messages.size() == resource.data.messages.size() + 1`, `<= 100`) and keep status `'open'` or `'resolved'`. Cannot touch `escalatedToAdmin`, `userId`, `metadata`, `createdAt`.
   - Moderators/admins can reply, update status, and escalate.
10. **`/auditLogs/{logId}`**:
    - Append-only immutable trail: moderators/admins can `create` (`actorUid == request.auth.uid`, `createdAt == request.time`); only admins can read; `update` and `delete` are permanently `false`.

## 3. Dirty Dozen Attack Payloads (Must All Be DENIED)
1. **Privilege Escalation (Role)**: Student updates `/users/{uid}` setting `role: 'admin'` or `tier: 'premium'`. -> DENIED (`affectedKeys` & immutable role/tier).
2. **Shadow Update / Field Injection**: Student updates `/users/{uid}` injecting unexpected field `isSuperAdmin: true`. -> DENIED (`affectedKeys().hasOnly(...)`).
3. **PII Blanket Read**: Student calls `list` on `/users` to harvest other users' emails. -> DENIED (`allow list: if isAdmin()`).
4. **Retired Question Leak**: Student reads `/questions/mikro-0012` where `status == 'retired'`. -> DENIED (`resource.data.status == 'active'`).
5. **Email Spoofing**: Attacker with unverified email `SuleymanKar60@gmail.com` (`email_verified: false`) tries to write `/questions/mikro-0099`. -> DENIED (`email_verified == true` mandatory).
6. **Timestamp Spoofing**: Client creates `/feedbacks/fb-1` with backdated `createdAt: Timestamp(2020-01-01)`. -> DENIED (`createdAt == request.time`).
7. **Force-Rename Bypass**: Restricted user with `forceRename: true` updates `/users/{uid}` setting `forceRename: false` while keeping the same `username`. -> DENIED (`username != resource.data.username`).
8. **Leaderboard Score Poisoning**: Student updates `/leaderboard/{uid}_kpss-a` jumping `weeklyScore` from `100` to `999999`. -> DENIED (`weeklyScore <= resource.data.weeklyScore + 300`).
9. **Telemetry Reset / Tampering**: Student updates `/telemetry/mikro-0001` resetting `totalAttempts` from `80` to `1`. -> DENIED (`totalAttempts == resource.data.totalAttempts + 1`).
10. **Cross-User Support Snooping**: User A reads `/supportTickets/DST-1001` owned by User B. -> DENIED (`resource.data.userId == request.auth.uid`).
11. **Ticket Escalation Spoofing**: Student updates own `/supportTickets/{id}` setting `escalatedToAdmin: true`. -> DENIED (`affectedKeys().hasOnly(['messages', 'status', 'updatedAt'])`).
12. **Audit Log Tampering**: Moderator or Admin attempts `update` or `delete` on `/auditLogs/{logId}`. -> DENIED (`allow update, delete: if false`).
