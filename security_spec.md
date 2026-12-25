# CineForge AI Firestore Security Specification

## 1. Data Invariants

1. Every user profile at `/users/{userId}` is strictly private to `request.auth.uid == userId` with a verified email.
2. Every project at `/projects/{projectId}` has an immutable `ownerId` matching `request.auth.uid`.
3. Every subcollection document (`stories`, `characters`, `scenes`, `mediaAssets`, `timelines`, `exports`, `history`) cannot exist without an existing parent `/projects/{projectId}` owned by `request.auth.uid`.
4. All `ownerId` and `projectId` fields are immutable after creation.
5. All `createdAt` fields must equal `request.time` on create and remain unchanged on update; `updatedAt` must equal `request.time` on create and update.
6. All document IDs match `^[a-zA-Z0-9_\-]+$` and are bounded to 128 characters.
7. History entries and media asset metadata are append-only (no arbitrary mutation except deletion by owner).
8. Completed or failed export jobs lock terminal states from further client mutation.
9. All `allow list` rules explicitly evaluate `resource.data.ownerId == request.auth.uid`.
10. Every string and list field enforces explicit size bounds.

## 2. The "Dirty Dozen" Attack Payloads

1. **Identity Spoofing on Project Create**: `{ "ownerId": "other_user_uid", "title": "Spoof" }` -> DENIED (`ownerId != request.auth.uid`).
2. **Shadow Field Injection on Project Create**: `{ "ownerId": "<uid>", "title": "Hack", "isAdmin": true }` -> DENIED (`hasOnly` rejects unknown keys).
3. **Unverified Email Write**: Valid project payload with `email_verified: false` -> DENIED.
4. **Orphan Subcollection Write**: Create scene under `/projects/nonexistent/scenes/s1` -> DENIED (`exists` + parent `ownerId` check fails).
5. **Cross-Tenant List Scraping**: `list` query on `/projects` without `where('ownerId', '==', uid)` -> DENIED (`resource.data.ownerId == request.auth.uid`).
6. **PII Read Leak**: User B calls `get` on `/users/userA` -> DENIED (`request.auth.uid == userId`).
7. **Owner Reassignment Attack**: Update project changing `ownerId` -> DENIED (`affectedKeys().hasOnly(...)` excludes `ownerId` and immutability check).
8. **ID Poisoning**: Create project with ID containing spaces or 500 chars -> DENIED (`isValidId`).
9. **Timestamp Forgery**: Create project with `createdAt: "2020-01-01T00:00:00Z"` -> DENIED (`createdAt == request.time`).
10. **Value Poisoning on Update**: Update project `title` with a 5000-character string or boolean -> DENIED (`isValidProject`).
11. **Terminal Export Mutation**: Update export job whose existing `status == 'completed'` back to `'queued'` -> DENIED.
12. **Array Overflow**: Create scene with `charactersPresent` containing 500 items -> DENIED (`size() <= 20`).
