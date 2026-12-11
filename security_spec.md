# DFC20283 Assessment Portal — Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Default Deny**: Any collection not explicitly matched (`/admins`, `/gradeSlips`) is denied for all reads and writes.
2. **Lecturer-Only Writes**: Only a signed-in user with a verified email matching `nurlianamusa@puo.mypolycc.edu.my` (or an existing `/admins/{uid}` document verified via `email_verified == true`) can create, update, delete, or list `/gradeSlips` records.
3. **Zero PII in `gradeSlips`**: Documents under `/gradeSlips/{slipId}` contain only numeric assessment marks (`0..100` or `null`), `updatedAt`, and `updatedBy`. Student names, matriculation IDs, classes, and emails are never stored in `/gradeSlips`.
4. **Unguessable Slip IDs & List Protection**: `slipId` must match `^[a-f0-9]{64}$` (64-char SHA-256 hex digest of `studentId` + `email`). Collection `list` on `/gradeSlips` is restricted strictly to `isLecturer()`.
5. **Strict Score Bounds & Schema Keys**: Every score field (`quiz1`, `quiz2`, `test`, `pw1`, `pw2`, `miniProject`) must be `null` or a number between `0` and `100`. Shadow fields are rejected via `hasAll` + `hasOnly` and `affectedKeys().hasOnly(...)`.
6. **Temporal & Identity Integrity**: `updatedAt == request.time` and `updatedBy == request.auth.uid` on every write.

## 2. Dirty Dozen Attack Payloads
1. Unauthenticated `create` on `/gradeSlips/{64-hex}` -> DENIED (`!isLecturer()`).
2. Signed-in non-lecturer student account (`other@gmail.com`) `create` or `update` on `/gradeSlips/{64-hex}` -> DENIED (`!isLecturer()`).
3. Unverified email spoofing (`email == nurlianamusa@puo.mypolycc.edu.my`, `email_verified == false`) -> DENIED.
4. Unauthenticated `list` query on `/gradeSlips` -> DENIED (`allow list: if isLecturer()`).
5. Signed-in non-lecturer `list` query on `/gradeSlips` -> DENIED (`allow list: if isLecturer()`).
6. Resource poisoning ID (`slipId = "short"` or 1KB string not matching `^[a-f0-9]{64}$`) on `get`/`create` -> DENIED (`!isValidSlipId(slipId)`).
7. Shadow field injection (`extraField: "hack"` alongside valid marks) -> DENIED (`keys().hasOnly(...)` / `affectedKeys().hasOnly(...)`).
8. Out-of-range score (`quiz1: 150` or `quiz1: -5`) -> DENIED (`!isValidScore(...)`).
9. Invalid score type (`quiz1: "85"`) -> DENIED (`!isValidScore(...)`).
10. Forged `updatedBy` UID (`updatedBy: "someone_else"`) -> DENIED (`updatedBy == request.auth.uid`).
11. Client-forged timestamp (`updatedAt: "2020-01-01T00:00:00Z"`) -> DENIED (`updatedAt == request.time`).
12. Privilege escalation (`other@gmail.com` creating `/admins/{uid}` with `role: "lecturer"`) -> DENIED.
