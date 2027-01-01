# AGENTS.md — AI Developer Handoff & Architecture Guide for **POST**

> **Purpose:** Quick developer & coding-agent handoff for **POST** (open-source Arabic editorial newsroom). For the full comprehensive Arabic/English system guide (single-file context for any AI model), read [`APP_GUIDE.md`](./APP_GUIDE.md).

---

## 1. Product Overview & Non-Negotiable Invariants

POST is an Arabic-first, RTL editorial newsroom web application combining:
- **Local-First Storage:** Works immediately with zero sign-in via browser `IndexedDB` + `localStorage`.
- **Stateless BYOK (Bring Your Own Key):** Users paste any provider API key (`Gemini`, `Anthropic`, `OpenAI`, `OpenRouter`, `DeepSeek`, `Groq`, `xAI`, or self-hosted `Ollama`/`vLLM`) directly in the Control Modal. Keys are stored **only** in the browser and forwarded per request via HTTP headers—never persisted on disk, logged, or exported in backups.
- **Free Live Web Research (Zero API Key Required):** Parallel retrieval across `GDELT DOC 2.0`, `Google News RSS`, `Bing News RSS`, a `Tier-A RSS` registry, `Wikipedia`, and optional self-hosted `SearXNG`, producing a numbered evidence dossier (`[S1]..[S10]`).
- **Automated Editorial Governance:** A bundled Markdown constitution (`ALGERIA_EDITORIAL_LINE/`) and lexicon (`editorial-lexicon/`) drive prompt compilation, post-generation guardrails, numeric/date fact verification, QA scoring, and human-in-the-loop Gate-0 review.
- **Optional Cloud Archive Sync:**
  - **Google Drive (`appDataFolder`):** Client-side OAuth (`drive.appdata` scope only). Access token lives strictly in JS memory (`inMemoryDriveToken`) and clears on sign-out. Backups strip secrets and carry a `SHA-256` checksum.
  - **Firebase / Firestore (optional institutional mode):** Rules & schema documented in `security_spec.md`, `firestore.rules`, and `firebase-blueprint.json` (project DB ID configured via `firebase-applet-config.json`).

### Hard Rules (Never Violate)
1. **Never persist user API keys server-side** or write them into logs, errors, exports, or cloud backups.
2. **Never add optional env flags back to `.env.example`** (AI Studio prompts users for secret values for every key listed there). Keep safe defaults in server code (`ALLOW_LOCAL_LLM` defaults `false`; `GDELT` and `Tier-A` feeds default `true`).
3. **Never touch `ALGERIA_EDITORIAL_LINE/` or `editorial-lexicon/`** unless the user explicitly asks to edit the editorial rules or lexicon.
4. **Never store Google Drive OAuth access tokens in `localStorage` or `sessionStorage`.** Keep them strictly in React/JS memory.
5. **Never use `window.alert`, `window.confirm`, or `window.open` for confirmation flows** (app runs inside sandboxed iframes). Use inline confirmation UI (`role="alertdialog"`).
6. **Keep local-first + BYOK working with zero login required.** Cloud sync must always remain optional.
7. **Keep security checks intact:** SSRF protection (`isSafePublicHttpUrl`), `ALLOW_LOCAL_LLM=true` gate for localhost/Ollama, `X-Request-Id` structured JSON logging with secret redaction, rate limiting, and `COOP: same-origin-allow-popups` (do NOT add `X-Frame-Options: DENY`, it breaks preview iframes).
8. **Run `npm run compile:policy` & `npm run validate:constitution`** whenever policy/constitution scripts or sources change.
9. **Never start long-lived dev servers inside shell tool calls** if the platform manages port `3000`. Use `npm run build` / `npm run build:server` for verification.

---

## 2. Repository Map

```text
/
├── server.ts                       # Express + Vite dev middleware / static prod server (PORT 3000)
├── server/
│   ├── aiProvider.ts               # Multi-provider orchestration & public provider info
│   ├── byok.ts                     # Stateless x-byok-* header parsing, SSRF/local gate, model listing
│   ├── constitutionLoader.ts       # Loads ALGERIA_EDITORIAL_LINE/ & policy assets at startup
│   ├── documentExtractor.ts        # PDF (unpdf) & DOCX (mammoth) extraction
│   ├── imageSearch.ts              # Safe editorial image search helper
│   ├── observability.ts            # Request ID, secret-redacting JSON logger, retry/backoff helper
│   ├── requestValidation.ts        # Strict request payload validation
│   ├── security.ts                 # Security headers, SSRF guards, rate limiter, log sanitizer
│   ├── ttlCache.ts                 # Bounded TTL cache for live web research (15 min)
│   ├── webResearch.ts              # Parallel research pipeline & [S1]..[S10] evidence dossier
│   ├── providers/                  # gemini.ts, anthropic.ts, openaiCompatible.ts, config.ts, types.ts
│   ├── research/
│   │   ├── articleExtractor.ts     # Local Readability-style full-article HTML extractor
│   │   ├── freeSearchEngines.ts    # GDELT DOC 2.0, Google/Bing RSS, Wikipedia, SearXNG JSON
│   │   └── tierAFeeds.ts           # Direct Tier-A official/international RSS registry
│   └── routes/
│       ├── systemRoutes.ts         # /api/health, /api/ready, /api/providers*, /api/editorial/rules, /images
│       ├── editorialRoutes.ts      # /api/editorial/chat (SSE), /api/editorial/rewrite-segment
│       └── documentRoutes.ts       # /api/editorial/extract-document (raw upload, registered before json parser)
├── src/
│   ├── main.tsx                    # Root ErrorBoundary, FirebaseProvider, App, OfflineBanner, prod SW register
│   ├── App.tsx                     # Workspace shell with lazy-loaded modals (Rules, EngineControl, Diff, Doc)
│   ├── firebase.ts                 # Single initializeApp, optional firestoreDatabaseId, GoogleAuthProvider + drive.appdata
│   ├── context/                    # WorkspaceUIContext, RulesContext, SessionsContext (+ actions/derivations)
│   ├── features/                   # Public barrel exports: audio, constitution, editor, export, sync, workspace
│   ├── hooks/                      # Stream SSE client, partial edit/batch repair, persistence, cloud sync, PWA/online
│   ├── components/
│   │   ├── EngineControlModal.tsx  # Provider dashboard, BYOK vault tab, env guide, PWA install button
│   │   ├── engine-control/         # ByokVaultTab, DriveSyncCard, ProviderCard, DefaultsPanel, EnvKeysGuideTab
│   │   ├── OnboardingModal.tsx     # 2-step quick setup wizard (ready utility modal)
│   │   ├── AboutProjectModal.tsx   # Project mission modal opened from welcome & header emblems
│   │   ├── ChatComposer.tsx        # Prompt composer, attachments, link bar, lock banners
│   │   ├── ChatThread.tsx          # Article cards, sources, QA scorecard, guardrail strip, export actions
│   │   ├── EditorialSidebar.tsx    # Redesigned 296px default rail: sessions, full constitution, attachments, console
│   │   ├── PublishPreviewModal.tsx # Live split edit & publish package preview
│   │   ├── RulesDrawer.tsx         # Constitution rules manager, conflicts, history, impact tester
│   │   ├── RevisionDiffModal.tsx   # Line & inline Arabic word diff viewer
│   │   ├── FirebaseProvider.tsx    # Auth context + in-memory Google Drive OAuth token lifecycle
│   │   └── OfflineBanner.tsx       # Offline indicator & PWAInstallButton.tsx
│   └── utils/
│       ├── constitutionDownload.ts # Single-file & pure UTF-8 ZIP constitution downloader (+ README_INDEX.md)
│       ├── byokStorage.ts          # Browser BYOK config, detectProviderFromApiKey, isByokConfigActive
│       ├── byokCrypto.ts           # Web Crypto AES-GCM + PBKDF2-SHA256 local vault encryption
│       ├── driveAppDataSync.ts     # Google Drive appDataFolder CRUD + updatedAt merge + SHA-256 verification
│       ├── backupIntegrity.ts      # Secret-stripped SHA-256 JSON backup envelope
│       ├── evidenceHash.ts         # SHA-256 evidence/content sealing
│       ├── overlapGuard.ts         # Verbatim source overlap / plagiarism detector
│       ├── tokenMeter.ts           # Mixed Arabic/Latin token & cost estimator
│       ├── offlineQueue.ts         # Coalescing retry queue for offline mutations
│       ├── editorialWorkflow.ts    # 4-role RBAC + SHA-256 hash-chained audit trail
│       ├── policyPack.ts           # White-label Policy Pack schema & validator
│       ├── cmsConnectors.ts        # WordPress, Ghost, Webhook, NewsML-G2 XML builders + HTTPS/SSRF guard
│       ├── factVerifier.ts         # Number/date verification against evidence matrix
│       ├── policyGuardrails.ts     # Lexicon, freshness, quantitative, dossier, QA score checks
│       ├── wordExport.ts           # Lazy DOCX/HTML/clipboard RTL export (word-export/*)
│       ├── publishToolkit.ts       # SEO JSON-LD, standalone HTML, headline swap
│       ├── storage.ts              # loadStoredSessions / saveStoredSessions (post_sessions_v1)
│       └── indexedDbStorage.ts     # IndexedDB persistence layer
├── scripts/                        # compile-ai-policy.mjs, validate-constitution.mjs, eval-constitution.mjs
├── policy-pack/manifest.example.json
├── deploy/searxng/settings.yml     # Optional SearXNG JSON-only Docker profile config
├── public/                         # PWA manifest.webmanifest, sw.js, icon.svg, generated PNG icons ONLY
├── ALGERIA_EDITORIAL_LINE/         # Core runtime editorial constitution (DO NOT DELETE OR RENAME)
├── editorial-lexicon/              # Core runtime lexicon shards (DO NOT DELETE OR RENAME)
├── Dockerfile & docker-compose.yml # Multi-stage production image + optional `--profile with-search` SearXNG
├── .github/workflows/ci.yml        # Runs check:prod + unit tests
└── security_spec.md / firestore.rules / firestore.rules.test.ts
```

---

## 3. Backend API Contract & BYOK Headers

| Method & Path | Purpose | Rate Limiter |
| :--- | :--- | :--- |
| `GET /api/health` | Liveness probe (reports safe defaults: `localLlmAllowed`, `gdeltEnabled`, `tierAFeedsEnabled`) | None |
| `GET /api/ready` | Readiness probe | None |
| `GET /api/providers` | Public list of server-configured providers (never exposes keys) | None |
| `POST /api/providers/test` | Tests a BYOK or server provider key live | `15 rpm` |
| `POST /api/providers/models` | Fetches live available models for a BYOK provider | `15 rpm` |
| `GET /api/editorial/rules` | Returns loaded governance rules metadata | None |
| `GET /api/editorial/images` | Editorial image search | `RATE_LIMIT_RPM * 2` |
| `POST /api/editorial/extract-document` | Raw file upload → extracted text (registered **before** `express.json`) | `max(10, RATE_LIMIT_RPM)` |
| `POST /api/editorial/chat` | Main article generation & conversion (SSE stream) | `RATE_LIMIT_RPM` |
| `POST /api/editorial/rewrite-segment` | Partial paragraph rewrite / batch repair | `RATE_LIMIT_RPM` |

### Stateless BYOK Request Headers
- `x-byok-provider`: `gemini | anthropic | openai | openrouter | deepseek | groq | xai | ollama` (validate against `VALID_PROVIDER_IDS` in `server/providers/types.ts`).
- `x-byok-key`: Provider API key (trimmed, max 512 chars, stripped of control chars).
- `x-byok-base-url`: Custom endpoint (validated via `isAllowedByokBaseUrl`; loopback requires `ALLOW_LOCAL_LLM=true`).
- `x-byok-model`: Optional model override (sanitized via `sanitizeRequestedModelName`).

---

## 4. Storage, Auth & Sync Architecture

1. **Default Local Mode (`src/utils/storage.ts` + `indexedDbStorage.ts`):**
   - Zero login required. Sessions live under `post_sessions_v1`.
2. **Google Drive Sync (`src/utils/driveAppDataSync.ts` + `DriveSyncCard.tsx`):**
   - Scope: `https://www.googleapis.com/auth/drive.appdata`.
   - `FirebaseProvider` caches the OAuth `accessToken` **only in JS memory** (`inMemoryDriveToken`), exposing `driveAccessToken`, `clearDriveToken`, and `signInWithGoogle(): Promise<string | null>`.
   - `uploadDriveArchiveFile` strips all secrets via `backupIntegrity.ts`, computes `SHA-256`, and uploads via multipart to `appDataFolder`.
   - `mergeSessionsByUpdatedAt` resolves conflicts without losing offline work.
   - `DriveSyncCard` displays an inline `role="alertdialog"` confirmation before overwriting or deleting remote Drive archives.
3. **Optional Firebase / Firestore (`src/firebase.ts`):**
   - Single `initializeApp(firebaseConfig)`.
   - `firestoreDatabaseId` is read optionally (falls back to default DB if omitted by self-hosters).
   - Security rules strictly enforce verified-owner isolation (`email_verified == true`), bounded strings/arrays, immutable identity/timestamp fields, and default-deny. Always keep `security_spec.md` and `firestore.rules.test.ts` in sync if touching rules.

---

## 5. Commands & Verification Workflow

```bash
# Development (port 3000)
npm run dev

# Full production check (policy compile + constitution validate/eval + tsc + rules lint + vite build + esbuild server)
npm run check:prod

# All unit tests (node:test via tsx — 283 tests currently passing)
npm test

# Individual checks
npm run lint              # tsc --noEmit
npm run lint:rules        # eslint firestore.rules
npm run build             # Vite SPA -> dist/
npm run build:server      # esbuild server.ts -> dist-server/server.js
npm run start:prod        # NODE_ENV=production node dist-server/server.js

# Docker self-hosting
docker compose up -d --build                          # Standalone (no DB)
docker compose --profile with-search up -d --build    # + private SearXNG JSON search
```

### Browser Testing Notes (Playwright)
- Do **not** wait for `networkidle` (Firestore/Vite keep persistent connections open). Wait directly for visible DOM locators.
- Submitting the initial prompt (`"ابدأ"`) shows `data-testid="research-red-overlay"` first — click/dismiss it before targeting header/modal buttons.
- `data-testid="open-engine-control-btn"` matches 2 DOM nodes; use `.first()`.
- `data-testid="tab-byok"` opens the BYOK tab containing `data-testid="drive-sync-card"`.
- Always verify `console.error` / `pageerror` count is `0` (ignore HMR WebSocket messages when `DISABLE_HMR=true`).

---

## 6. Completed Work & Remaining Institutional Items

All core in-repo features, UI integrations, Docker packaging, CI, observability, PWA, BYOK vault (with optional `AES-GCM` passphrase lock), live token meter, Arabic error diagnostics, `OnboardingModal`, `AboutProjectModal`, redesigned `EditorialSidebar` tabs (`296px` default rail), full expanded `SidebarConstitutionTab` (`58` runtime constitution docs + quick actions + UTF-8 ZIP download), **Unified `POST V1.0` Constitution & 3-Injection Evolution** (`00_Dynamic_Facts.json` `00.4` with `12` central dynamic facts `FACT-001..012`, standardized «الفحص المضاد» protocol replacing deprecated naming, `2.22_Breaking_News_And_Live_Broadcast_SOP.md` + `5.2 §8` Attribution & Local Testimony Shield, `2.20_Universal_Topic_And_Register_Protocol.md`, `5.6_Legislative_Reference_Matrix.md` with verified `JORADP` statutes & `Law 26-06`/`Decree 26-206` **69 wilayas**, `00_AI_Policy_Pack.json` `v1.0`, `2.3A`, `23` domain glossaries, `158` trilingual AR/FR/EN terms, `80` deterministic guards incl. `LEX-069..080`, `49` advisory checks incl. `ADV-046..049`, `74` contrast pairs, `15` legal anchors, `59` validated governance files, and `74/74` golden evals — manual governance only), **External Text Compliance Auditor & 14+ Custom Compliance Profiles** (14 categorized built-in newsroom profiles + `localStorage`-persisted custom manual profiles with normalized 100% weights & custom forbidden phrases `CUSTOM-###`, JSON pack export/import + optional Google Drive `appDataFolder` sync in `DriveSyncCard.tsx`, instant zero-API **auto-fix with inline word/line diff** `applyComplianceFixes`, **side-by-side 2-profile comparison table** inside `ComplianceAuditCard.tsx`, `localStorage`-persisted **Editorial Review Comments / Track Changes Notes** via `EditorialReviewPanel.tsx` + `reviewComments.ts`, `focus-visible` keyboard outlines & mobile responsive tables, dynamic facts cross-checking `FACT-*`, and benchmark `complianceAuditor.benchmark.test.ts`: `12/12` clean controls with `0` false-positive errors, `12/12` targeted violations caught), **Prompt Optimization & Real Provider Caching** (mode-aware distillation, section-level routing, deduplicated policy cards, Anthropic `cache_control: ephemeral`, OpenAI `prompt_cache_key`, Gemini implicit prefix caching telemetry), **Research & Grounding Engine** (`trilingualQuery.ts`, `detectSourceContradictions`, live `evidence` SSE, `factVerifier.ts`), **Editorial Craft & Living Fact Ledger** (`evidenceBlueprint.ts`, `arabicCraftAnalyzer.ts`, `livingFactLedger.ts` with IndexedDB `v3` `fact_ledger`), **Live Daily Photo & Procedural Backdrops** (Bing Daily Photo + Wikimedia Commons featured landscapes + procedural canvas engines, attribution badge), **Editorial Motion System** + rectangular `light-sweep` prompt border, simplified mobile header + Rolldown code-splitting, Google Drive `appDataFolder` sync, `WorkflowCmsPanel`, local newsroom KPIs, bundle budget gate, **Phase 1 Unified Workspace Storage System** (`src/utils/workspace-storage/*` with `browser` IndexedDB v3 + `web_file` File System Access API + `tauri_file` atomic `.tmp`→`rename` desktop adapter seam, `SHA-256` secret-stripped `.post.json` envelopes, external modification conflict detection & `mergeUnifiedWorkspaces`, 7-day daily backup rotation, debounced auto-save + `flushPendingSave()`, `WorkspaceStorageCard.tsx` with inline `role="alertdialog"` confirmations, and clickable `sidebar-storage-badge` deep-linking straight to storage settings), **Phase 2 Tauri v2 Desktop Scaffold** (`src-tauri/` with `Cargo.toml`, `tauri.conf.json`, least-privilege `capabilities/default.json`, Rust sidecar lifecycle manager & hardened `post_fs_*` / `post_pick_*` IPC commands in `src/lib.rs`, `server/desktopEnv.ts` loopback binding + `POST_RESOURCES_DIR` + strict Tauri CORS + `POST_SIDECAR_READY` handshake, `src/utils/apiBase.ts` `resolveApiUrl` across all 8 frontend `/api/*` call sites, `tauriBridgeRuntime.ts`, `scripts/stage-desktop-sidecar.mjs`, `scripts/check-version-sync.mjs`), **Phase 3 GitHub Releases CI/CD** (`.github/workflows/release-desktop.yml` for tag-triggered & manual Windows `.exe` builds via `windows-latest`, Bun sidecar compilation, auto icon generation, optional updater signing via secrets, `scripts/bump-version.mjs`, `scripts/check-release-ready.mjs`, `RELEASE.md`), **Phase 4 Signed Auto-Updater** (`src-tauri/src/lib.rs` hardened `post_check_update` / `post_install_update` with `pubkey`/HTTPS guard, progress events & clean sidecar shutdown before `app.restart()`, decoupled `src/utils/appUpdater.ts` with SemVer/sanitization/pre-restart `flushPendingSave()` gate, `src/hooks/useAppUpdater.tsx` silent startup check, `UpdateCheckerCard.tsx` inside `EngineControlModal` & `AboutProjectModal`, `UpdateNotificationBar` & `UpdatePromptDialog` `role="alertdialog"`), **`v1.1.0-beta.1` Release & Updater Hardening** (`scripts/lib/changelog.mjs` + `scripts/extract-changelog-notes.mjs`, `src/utils/updateDiagnostics.ts` secret-free diagnostics panel & copy button, Stable/Beta channel segmented toggle with `skippedVersion` reset, `verificationLevel` disclosure across TS & Rust, local-ahead-of-remote status phrasing, Windows sidecar smoke test + conditional Ed25519 signing + `SHA256SUMS.txt` upload in `release-desktop.yml`, `RELEASE.md` beta-to-stable workflow), and **`345/345` passing unit tests** are complete. (See [`APP_GUIDE.md`](./APP_GUIDE.md), [`ROADMAP.md`](./ROADMAP.md), [`RELEASE.md`](./RELEASE.md), and [`src-tauri/README.md`](./src-tauri/README.md).)

### Remaining Optional / External-Environment Items
- **Playwright E2E Suite & Concurrency Load Test** (in a dedicated CI runner with mock/live provider keys).
- **Multi-user server-synced Inline Comments** (local single-browser `EditorialReviewPanel` shipped).
- **Institutional items requiring host organization infrastructure:**
  - Air-Gapped On-Premise Deployment Validation (internal `vLLM`/`Ollama` + internal `SearXNG`, zero outbound egress).
  - Enterprise SSO Integration (`OIDC / SAML / LDAP`, e.g., Keycloak).
  - Licensed Closed News-Agency Connectors & `ISO 27001` / Multi-Tenant Security Audit.

---

## 7. Quick Checklist for Making Changes Safely
1. Inspect existing utilities before writing new ones (many helpers already live in `src/utils/` and `server/`).
2. Keep edits minimal and strictly typed (no `any` leaks, no unused imports).
3. Add or update co-located `*.test.ts` unit tests (`node:test` + `node:assert/strict`) for any pure logic.
4. Run in parallel at the end: `npm run lint`, `npm run build`, `npm run build:server`, and `npm test`.
5. For UI changes, verify dark & light RTL views at `http://localhost:3000` with zero console errors, then remove `.playwright-cli/` before finishing.
6. Update Section 6 of this file (`AGENTS.md`) as backlog items are completed.
