# Firestore Security Specification (`POST` Cloud Archive)

## 1. Data Invariants

1. **Verified Owner Isolation (PII & Archive Privacy)**:
   - Every document under `/users/{userId}` (including `UserProfile`, `ArchivedSession`, and `ArchivedMessage`) is strictly private to the authenticated, email-verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`).
   - Unauthenticated users and other authenticated users receive `PERMISSION_DENIED` on all `get`, `list`, `create`, `update`, and `delete` operations.
2. **Master Gate Relational Integrity**:
   - An `ArchivedSession` under `/users/{userId}/sessions/{sessionId}` requires the parent `/users/{userId}` profile document to exist on create and be owned by `request.auth.uid`.
   - An `ArchivedMessage` under `/users/{userId}/sessions/{sessionId}/messages/{messageId}` requires the parent session document to exist on create and be owned by `request.auth.uid`, with `incoming().sessionId == sessionId` and `incoming().id == messageId`.
3. **Strict Schema & Zero Shadow Fields**:
   - Every `create` enforces exact required keys (`keys().hasAll(...)`) and allowed keys (`keys().hasOnly(...)`) matching `firebase-blueprint.json`.
   - Every `update` validates the full incoming document with `isValid[Entity](incoming())` AND restricts modified fields using `incoming().diff(existing()).affectedKeys().hasOnly([...])`.
4. **Immutable ("Immortal") Identity & Temporal Fields**:
   - `ownerId`, `id`, `createdAt`, `clientCreatedAt` (and `sessionId`, `role` for messages; `email` for profiles) cannot be changed after creation.
   - `createdAt == request.time` on `create`, and `updatedAt == request.time` on `update`.
5. **Bounded Strings, Arrays & Validated IDs**:
   - All path IDs match `^[a-zA-Z0-9_-]+$` and `size() <= 128`.
   - Every string field enforces an upper `.size()` bound matching `firebase-blueprint.json`.
   - `attachmentNames` is strictly bounded to `size() <= 5` and verifies `size() > 0 && [0] is string` (or empty list).
6. **Secure List Queries**:
   - Every `allow list` explicitly checks `resource.data.ownerId == request.auth.uid` alongside verified owner identity (no blanket `isSignedIn()` reads).
7. **Default-Deny Safety Net**:
   - The root catch-all `match /{document=**} { allow read, write: if false; }` denies access to all unlisted paths.

## 2. The "Dirty Dozen" Attack Payloads

1. **Identity Spoofing on Profile Create**: User `alice` creates `/users/alice` with `ownerId: "bob"`.
   - Expected: `PERMISSION_DENIED` (`ownerId == request.auth.uid`).
2. **Email Spoofing (Unverified Token)**: User with `email_verified: false` attempts to read or write `/users/alice`.
   - Expected: `PERMISSION_DENIED` (`email_verified == true` required).
3. **PII Cross-User Read**: Authenticated user `bob` attempts `get` on `/users/alice` (contains `email`).
   - Expected: `PERMISSION_DENIED`.
4. **Shadow Field Injection on Session Create**: User `alice` creates a session containing ghost field `isAdmin: true`.
   - Expected: `PERMISSION_DENIED` (`keys().hasOnly(...)`).
5. **Ghost Field on Update**: User `alice` updates `/users/alice` with `affectedKeys` including `role: "admin"`.
   - Expected: `PERMISSION_DENIED` (`affectedKeys().hasOnly(...)`).
6. **Immutable `ownerId` Hijack**: User `alice` updates an existing session changing `ownerId` to `"bob"`.
   - Expected: `PERMISSION_DENIED` (`incoming().ownerId == existing().ownerId`).
7. **Forged Client Timestamp on Create**: User `alice` creates a session with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
   - Expected: `PERMISSION_DENIED` (`incoming().createdAt == request.time`).
8. **Path Poisoning (Invalid / Oversized ID)**: User `alice` creates `/users/alice/sessions/bad$id!` or a 200-char ID.
   - Expected: `PERMISSION_DENIED` (`isValidId(sessionId)`).
9. **Denial-of-Wallet Oversized Text**: User `alice` writes a message with `text` exceeding 200,000 characters.
   - Expected: `PERMISSION_DENIED` (`data.text.size() <= 200000`).
10. **Array Bomb (`attachmentNames`)**: User `alice` creates a message with 6 items in `attachmentNames` (exceeds max 5).
    - Expected: `PERMISSION_DENIED` (`attachmentNames.size() <= 5`).
11. **Value Poisoning on Update**: User `alice` updates a whitelisted session field `title` to a boolean `true` or empty string `""`.
    - Expected: `PERMISSION_DENIED` (`isValidArchivedSession(incoming())`).
12. **Orphaned Message Write (Master Gate Bypass)**: User `alice` writes a message under non-existent `/users/alice/sessions/missing_sess/messages/m1`.
    - Expected: `PERMISSION_DENIED` (`exists(...)` parent session check).

## 3. Test Verification

All 12 invariants above are encoded and verified in `/firestore.rules.test.ts`.
