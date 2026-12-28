# FIX.md — UI Issues & Fix Log

This file documents all UI/runtime issues found during the 4-phase plan, fixes already applied, and remaining items to tackle.

---

## 1. Issues Found

### A. Typecheck / Build Errors (already fixed)
- `Input.tsx`: `size="sm"` was rejected because `InputHTMLAttributes<HTMLInputElement>` has no `size` prop.
  - Fix: Changed props to `Omit<InputHTMLAttributes<HTMLInputElement>, 'size'>` and added `size?: 'sm' | 'md'` with matching size classes.
- `CategoriesView.tsx`: Extra `</div>` after the Select wrapper prematurely closed the grid container.
  - Fix: Removed the stray `</div>`, restored zebra striping (`txnClass`/`isAlternate`), added debounced search (300ms), replaced `formatPaise`→`formatInr`, converted inputs/selects/buttons to `Select`/`Input`/`Button`, fixed `useMemo` deps.

### B. Lint Errors (already fixed)
- Cleaned `npm run lint` to 0 warnings across `lint:html`, `lint:css`, and ESLint.
- Verified `npm run build` passes (63 modules).

### C. Runtime Bugs (already fixed)
- **Session poll kicked user back to Upload / Dashboard**
  - Root cause: poll used stale closure `session`, called `getMe('')` with no CSRF token, cleared session on failure, then next successful poll forced `setView('upload')`.
  - Fix (`40da726`): poll now uses `sessionRef` for live CSRF token, only navigates to Upload on initial session establishment, ignores poll failures so live sessions are never clobbered.
- **Upload failures silent / GPay upload failing**
  - Root cause: `accept` attribute was space-separated (browsers ignore it); catch block only surfaced `ApiError` messages, regular `Error`/non-Error throws fell back to generic/undefined.
  - Fix: `ALLOWED_UPLOAD_EXT` changed to comma-separated (`.xls,.xlsx,.csv,.pdf`); catch block extracts message from `ApiError` → `Error` → generic fallback; toast always shows on failure.
- **Privacy Centre white screen**
  - Root cause: `PrivacyCentre.tsx` returns `null` when `privacy === null` (no loading/error/empty state). Component only renders when `session && view === 'privacy'`.
  - Status: **NOT FIXED YET** — see Remaining below.

### D. Missing Router / Single URL
- All views (`landing`, `upload`, `preview`, `reconcile`, `dashboard`, `categories`, `privacy`, `privacy-notice`, `security`, `terms`) are toggled by React state (`view`) inside one `<main>`. No `react-router-dom`, no real URLs, no `history.pushState`.
- Navbar uses `<button onClick={() => go(v)}>` instead of `<Link>`.
- Status: **NOT FIXED YET** — see Remaining below.

---

## 2. Fixes Already Applied (Committed)

| Commit | Message | Files |
|--------|---------|-------|
| `b085935` | feat: complete Phase 4 UI polish + demo package | multiple |
| `ed0611e` | docs: mark Render env vars as configured in PHASE.md | docs/PHASE.md |
| `b7d532e` | fix: upload accept attribute + session poll navigation | frontend/src/App.tsx, frontend/src/components/UploadView.tsx |
| `40da726` | fix: session poll no longer kicks user out of dashboard; upload errors always surface | frontend/src/App.tsx, frontend/src/components/UploadView.tsx |

---

## 3. Remaining Work (Next Steps)

### 3.1 Fix Privacy Centre White Screen (Highest Priority)

**Goal:** `PrivacyCentre` should never show a blank white page.

**Plan:**
1. In `frontend/src/components/PrivacyView.tsx` (or inline `PrivacyCentre` in `App.tsx`), add three render states:
   - **Loading:** show `Spinner` + text "Loading privacy settings…"
   - **Error:** show `Alert` (tone=danger) with dismissible close
   - **Content:** render the actual privacy cards when `privacy` is loaded
   - **Empty:** show friendly text "No privacy data available" when genuinely empty
2. Ensure `loadPrivacy()` runs when entering the privacy view (`useEffect` on session/view transition).
3. Verify `Alert` is imported from `frontend/src/components/ui/index.ts` in all trust pages (`PrivacyView.tsx`, `SecurityView.tsx`, `TermsView.tsx`).

### 3.2 Add Client-Side Routing (Separate URLs)

**Goal:** Each view gets its own URL so users can navigate/bookmark/refresh.

**Plan:**
1. Install `react-router-dom`:
   ```
   cd frontend && npm install react-router-dom
   ```
2. Refactor `frontend/src/App.tsx`:
   - Wrap app in `BrowserRouter`
   - Use `Routes` + `Route` with paths:
     - `/` → landing
     - `/upload` → upload
     - `/preview/:id` → preview
     - `/reconcile` → reconcile
     - `/dashboard` → dashboard
     - `/categories` → categories
     - `/privacy` → privacy
     - `/privacy-notice` → privacy-notice
     - `/security` → security
     - `/terms` → terms
3. Replace `navigate()`/`onNavigate` callbacks with `useNavigate()`.
4. Convert `frontend/src/components/Navbar.tsx` `<button onClick>` items to `<Link to="/path">` components.
5. Update all child components that call `onNavigate` to use `useNavigate()`.
6. Keep skip-to-content link `#main-content` and mobile hamburger working.

### 3.3 Verify Upload Error Toasts

**Goal:** Confirm GPay and all upload failures show a toast alert.

**Plan:**
1. Test upload with various file types (CSV, XLSX, PDF, GPay).
2. Confirm a toast appears for every failure type (network, validation, server error).
3. If GPay still silent, check backend logs — issue may be server-side (Neon connection, file size limits, PDF parsing).

### 3.4 Re-verify Full Gate

After all edits:
```
cd frontend && npm run typecheck && npm run lint && npm run build
```
All must pass cleanly.

---

## 4. Relevant Files

- `frontend/src/App.tsx` — session state/poll, view routing, PrivacyCentre inline component, delete handlers
- `frontend/src/components/UploadView.tsx` — upload form, drag/drop, `uploadDocument`, error/toast handling
- `frontend/src/components/PrivacyView.tsx` — privacy page wrapper (white screen source)
- `frontend/src/components/PrivacyCentre.tsx` (inline in App.tsx) — privacy settings UI, returns `null` when `!privacy`
- `frontend/src/components/SecurityView.tsx` — security page, needs `Alert` + anchor nav
- `frontend/src/components/TermsView.tsx` — terms page, needs `Alert` + anchor nav
- `frontend/src/components/Navbar.tsx` — needs `<Link>` instead of `<button>`
- `frontend/src/lib/api.ts` — `apiFetch`, `ApiError`, `getMe`, `uploadDocument`
- `frontend/src/components/ui/Input.tsx` — `size` prop type fix (already applied)
- `frontend/src/components/ui/index.ts` — barrel exports (`Alert`, `Spinner`, `Button`, etc.)
- `frontend/src/lib/format.ts` — `formatInr`, `formatDate`, `capitalize`, `reasonLabel`
- `docs/PHASE.md` — Phase 4 status tracking

---

## 5. How to Handle UI Errors Going Forward

1. **Always run the gate** after touching UI files: `npm run typecheck && npm run lint && npm run build`.
2. **Never leave a component returning `null` without a loading/error/empty state** — that causes white screens.
3. **Surface every error** — catch blocks should extract messages from `ApiError` → `Error` → generic fallback and show a toast.
4. **Use `<Link>` for navigation** — never `<button onClick={() => go(path)}>` if you want real URLs.
5. **Document changes in FIX.md** — add new issues here as they're found.

---

*Last updated: Mon Dec 28 2026*