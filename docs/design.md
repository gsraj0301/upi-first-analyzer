# Hisaab: Design System

**Product:** Hisaab (formerly "UPI-First Finance Analyzer")
**Status:** v1 baseline. Companion to `SPEC.md` (screens and behaviour) and `TRUST_PRIVACY.md` (privacy promises).
**Audience for this file:** anyone building or reviewing Hisaab's UI, including AI coding tools. When in doubt, follow this file.

---

## 1. What the interface must make people feel

Hisaab asks people to upload their bank statement. That is a big ask, so the design has one job: earn trust in the first 10 seconds and keep it on every screen.

| Feeling | How the design delivers it |
|---|---|
| **Safe** | Calm colours, no flashy fintech tricks, privacy shown in the UI (receipts, delete buttons), never hidden in a footer |
| **In control** | One main action per screen, nothing happens without the user's say, every result has a "why?" |
| **Clear** | Plain words, aligned numbers, no jargon, no unexplained colours |
| **Fair** | Honest about uncertainty: if Hisaab is not sure, it says "Please check", never pretends |

**Brand idea:** *hisaab* means account or reckoning ("hisaab-kitaab"). The look is a clean, warm ledger: precise, calm, and a little Indian, not a bank and not a game.

---

## 2. Principles

1. **Evidence on everything.** Any match, mismatch or fee can be opened to show the original statement line and the rule used.
2. **Never alarm without cause.** Red is only for real errors. Fees and open items are information, not danger.
3. **Never colour alone.** Every status has an icon and a word.
4. **Privacy is a feature you can see.** Show what was read, what was stored and what was deleted.
5. **Numbers are the product.** Money must be aligned, grouped the Indian way and easy to scan.
6. **Mobile first.** Most users will open this on a phone with a statement they just downloaded.
7. **Less, but complete.** One primary button per screen. No decorative extras.

---

## 3. Colour

### 3.1 Tokens

| Token | Hex | Use | Contrast check |
|---|---|---|---|
| `--hs-primary` | `#0F766E` | Primary buttons, links, "Matched" | 5.47:1 with white text |
| `--hs-primary-dark` | `#115E59` | Hover, pressed, text on tint | 6.71:1 on primary tint |
| `--hs-primary-tint` | `#E6F4F1` | Matched backgrounds, selected rows | |
| `--hs-bg` | `#FAF8F4` | App background (warm paper) | |
| `--hs-surface` | `#FFFFFF` | Cards, sheets, modals | |
| `--hs-border` | `#E7E2D9` | Dividers, card borders | |
| `--hs-text` | `#0F172A` | Headings, body | 16.83:1 on background |
| `--hs-text-muted` | `#526072` | Captions, helper text | 6.05:1 on background |
| `--hs-review` | `#B45309` | "Please check" text and icons | 4.51:1 on its tint |
| `--hs-review-tint` | `#FEF3C7` | Review chip and card background | |
| `--hs-fee` | `#475569` | Bank charge text and icons | 6.69:1 on its tint |
| `--hs-fee-tint` | `#EEF1F5` | Bank charge background | |
| `--hs-error` | `#B91C1C` | Real errors only | 5.30:1 on its tint |
| `--hs-error-tint` | `#FEE2E2` | Error background | |

All text and background pairs above meet WCAG AA (4.5:1). Check new pairs before using them.

### 3.2 Meaning of colours (do not reuse for other meanings)

| Colour | Meaning | Examples |
|---|---|---|
| Teal | Settled, safe, the main action | Matched groups, Confirm, Upload |
| Amber | Needs the user's judgement | Suggested matches, open items |
| Slate | Neutral information | Bank charges (fees), metadata |
| Red | Something is wrong and must be fixed | Failed parse, broken balance, delete confirmation |

### 3.3 Chart palette (muted, distinguishable, colour-blind friendly with labels)

`#0F766E` teal, `#3B5B8C` slate-blue, `#C58A1B` ochre, `#B5533C` clay, `#7FA38A` sage, `#7A5C8E` plum, `#94A3B8` grey (use for "Other").
Always show category names and amounts next to the chart. Never rely on the legend colour alone.

### 3.4 CSS variables

```css
:root {
  --hs-primary: #0F766E;
  --hs-primary-dark: #115E59;
  --hs-primary-tint: #E6F4F1;
  --hs-bg: #FAF8F4;
  --hs-surface: #FFFFFF;
  --hs-border: #E7E2D9;
  --hs-text: #0F172A;
  --hs-text-muted: #526072;
  --hs-review: #B45309;
  --hs-review-tint: #FEF3C7;
  --hs-fee: #475569;
  --hs-fee-tint: #EEF1F5;
  --hs-error: #B91C1C;
  --hs-error-tint: #FEE2E2;
}
```

### 3.5 Tailwind config (extend)

```js
// tailwind.config.js
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        hs: {
          primary: "#0F766E",
          "primary-dark": "#115E59",
          "primary-tint": "#E6F4F1",
          bg: "#FAF8F4",
          surface: "#FFFFFF",
          border: "#E7E2D9",
          text: "#0F172A",
          muted: "#526072",
          review: "#B45309",
          "review-tint": "#FEF3C7",
          fee: "#475569",
          "fee-tint": "#EEF1F5",
          error: "#B91C1C",
          "error-tint": "#FEE2E2",
        },
      },
      borderRadius: { card: "12px", control: "8px" },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
    },
  },
};
```

Note: SPEC says no third-party fonts or scripts on app pages. Self-host Inter (or use the system stack only).

---

## 4. Typography

- **One family:** Inter (self-hosted) with the system sans fallback. No decorative fonts in the app.
- **Money and numbers:** always `font-variant-numeric: tabular-nums` so digits align in columns.
- **Scale (mobile / desktop):**

| Style | Size / line height | Weight | Use |
|---|---|---|---|
| Display | 28/34 → 36/42 | 700 | Landing headline only |
| H1 | 22/28 → 28/34 | 700 | Screen titles |
| H2 | 18/24 → 20/28 | 600 | Section titles |
| Body | 16/24 | 400 | Default text (never below 16px on mobile) |
| Small | 14/20 | 400 | Captions, helper text |
| Amount (large) | 24/30 | 600 | Summary numbers |

- Keep line length under about 70 characters for explanations.

### Indian number format

Show money as `₹1,23,456.00` (lakh/crore grouping), with the `₹` symbol attached, two decimals in tables. Use one shared `formatINR(paise)` helper everywhere. Debits and credits use words or signs plus icons, not colour alone (`−₹250.00 Paid`, `+₹1,000.00 Received`).

---

## 5. Layout, spacing and shape

- **Spacing:** 4px base, used in multiples of 8 (8, 16, 24, 32, 48).
- **Page width:** content max 1040px on desktop, full width with 16px side padding on mobile.
- **Cards:** white surface, 1px `--hs-border`, radius 12px, subtle shadow only on hover or modals (`0 1px 2px rgba(15,23,42,0.06)`).
- **Controls:** radius 8px, minimum touch target 44x44px.
- **Tables:** become stacked cards under 640px. Never make users scroll sideways.
- **Whitespace:** generous. A calm page feels safer than a dense one.

---

## 6. Voice and microcopy

Plain, warm, specific. Short sentences. No jargon, no hype, no fear.

| Instead of | Write |
|---|---|
| "Reconciliation completed with 3 exceptions" | "112 payments matched. 3 need your check." |
| "Parse failed" | "We couldn't read row 14. Tap to fix it." |
| "Ambiguity detected" | "Two payments look the same. Please choose." |
| "Your data is secure" | "Your file is read in memory and never saved." |

**Status words (use exactly these):**

| Backend status | User sees |
|---|---|
| `exact` (auto) | **Matched** |
| `fee_adjusted` | **Matched after bank charges** |
| `refund` | **Refund matched** |
| `suggested` | **Please check** |
| `open` | **Not matched** plus a plain reason (see below) |
| fee finding | **Bank charge** |
| flagged row | **Needs fixing** |
| `confirmed` | **Ready** |

**Open-item reasons in plain words:** "Failed in the app", "Still pending in the app", "Paid from another account", "Not in your bank statement", "Not in your UPI statement", "Two payments look the same".

**Landing headline (working):** "Your bank and UPI statements, matched." Sub-line: "No bank login. No OTP. Your file is read and never stored."

**Empty states:** helpful, not blank. Example: "Add your bank statement and your Google Pay statement to see what matches."

---

## 7. Components

### Buttons
- **Primary:** teal fill, white text, radius 8px, 48px tall on mobile. One per screen.
- **Secondary:** white with teal border and text.
- **Destructive:** red outline until confirmed, then red fill. Always a confirmation step ("Type DELETE" is not needed; a clear two-step is enough).
- **Disabled:** reduced contrast plus a reason on tap ("Fix 2 rows to continue").

### Status chips
Icon + word + tint background: Matched (teal, check), Please check (amber, eye), Bank charge (slate, receipt), Needs fixing (red, alert). Chips never rely on colour alone.

### Match group card
Header: status chip + amount. Body: bank line and UPI line, shown side by side on desktop and stacked on mobile. Footer: "Why?" opens the evidence drawer. Suggested cards show **Accept** and **Reject** buttons with equal weight, so neither is pushed.

### Evidence drawer (the trust centrepiece)
Slides up on mobile, side panel on desktop. Contains: the original statement line(s) quoted, the rule in plain words ("Same UPI reference, same amount, 1 day apart"), the arithmetic for fee matches (`₹10,000.00 − ₹82.20 fee − ₹14.80 GST = ₹9,903.00`), and the rule ID and version in small muted text.

### Privacy receipt
Shown after every upload. Teal check, then three lines: **Read:** 123 rows. **Saved:** your transactions (not the file). **Deleted:** the original file, at 14:32. Plus the retention date and a **Delete now** link.

### Upload area
Large target, clear file types, size limit hint, consent checkbox in plain words above the button. Show progress as "Reading your statement..." not a spinner alone.

### Row editor (preview and fix)
Flagged rows first. Inline edit, with the expected value shown ("Balance should be ₹12,450.00"). Skip row is a secondary action. Confirm stays disabled with the reason visible.

### Summary cards (dashboard)
Max four: Matched, Please check, Not matched, Bank charges. Big number, small label, never more than that.

### Toasts and errors
Calm, specific, with a next step. Errors never blame the user. Never show codes alone; codes go in a "details" line.

---

## 8. Screens (follows SPEC section 7, updated for v1)

1. **Landing:** headline "Your bank and UPI statements, matched.", hero image/PreviewCard, 3-step "How it works", trust strip (No bank login, File never stored, Evidence on every match), CTA **Analyze privately**, GitHub issues contact link, footer copyright "Made by Raj G man".
2. **Consent and upload:** short plain-language consent, single self-contained upload area (Bank statement / UPI statement), drag & drop / browse file, PDF password shown only when PDF file selected, consent label with "Read the privacy notice" button, h-12 "Upload and preview" submit button; provider auto-detected ('auto'), no provider selector; privacy receipt after each upload.
3. **Row preview and fix:** summary line, flagged rows first, inline edit for flagged rows, Skip row action, Confirm disabled while errors remain; collapsible `<details>` run details with arithmetic.
4. **Results:** five summary cards (Matched, Please check, Not matched, Bank charges, Subscriptions) with amounts in Indian number format; doughnut spend-by-category chart with data-table alternative below; fee findings section with individual charge rows; hidden subscriptions section with merchant, monthly/yearly cost, occurrence count, and dates; collapsible run details (`<details>`) showing total and each finding; empty state shows "Upload your first statement" CTA when no data.
5. **Dashboard:** same as Results view above; accessible via dashboard nav link; card hierarchy matches design tokens (12px radius, 8px control radius, teal primary, warm-paper surface).
6. **Categories:** list with inline category change, "Always do this" toggle, category rule management; tabular-nums on amounts.
7. **Export:** omitted from v1 per user decision. Future: Excel and PDF report from stored reconciliation results with summary, group table, evidence quotes, open items, fee findings, category totals, methodology and privacy note.
8. **Privacy centre:** what is stored (live counts: documents/rows/transactions, retention expiry), receipts, delete document, delete all, delete account; trust pages (/privacy, /security, /terms) accessible outside session gate; footer includes "Made by Raj G man", Privacy, Security, Terms links; activity log view available under account.
9. **Terms of use:** plain-language terms v2026-12-27, versioned; skips session gate; accessible from footer.

**Navbar:** present on all pages; session links (Upload, Matches, Dashboard, Categories, Privacy centre) for authenticated users; public links (Privacy, Security, Terms) for unauthenticated visitors; mobile hamburger menu; LogoMark home button.
**Footer:** present on all pages; logo + tagline "Made by Raj G man", Privacy/Security/Terms buttons (navigate via `onNavigate` callback).

---

## 9. Motion

Minimal and purposeful: 150-200ms fades and slides for drawers and chips. No bouncing, confetti or looping animation. Respect `prefers-reduced-motion` (turn all motion off).

---

## 10. Accessibility checklist

- All text/background pairs meet 4.5:1 (checked in section 3.1).
- Visible focus ring on every control: 2px teal outline with 2px offset.
- Every input has a visible label (not placeholder only).
- Status never depends on colour alone.
- Touch targets at least 44x44px.
- Charts have a data table alternative.
- Works with the browser zoomed to 200% and with screen readers (semantic HTML, `aria-live` for upload progress).
- No third-party scripts, fonts or trackers on app pages.

---

## 11. Do and don't

**Do**
- Use teal for the one thing you want the user to do next.
- Show the evidence behind every claim.
- Say what happened to the user's file, in plain words.
- Keep screens short and one-purpose.

**Don't**
- Use red for fees, open items or anything that is not a real error.
- Use neon gradients, stock photos, countdown timers or fake urgency.
- Put a padlock on every screen (use it once, where it means something).
- Add dark patterns (hidden delete, pre-ticked consent, guilt-trip copy).
- Show an amount without the ₹ symbol, or in a non-aligned column.

---

## 12. Logo and wordmark (to design)

- Wordmark: "Hisaab" in Inter semibold, teal on light backgrounds.
- Mark idea: two overlapping statement slips forming a check, in teal and amber. Keep it simple enough to work at 16px (favicon).
- Provide a one-colour version (ink) and a white version for dark backgrounds.
- Check the name and logo against IP India trademark search and domain availability before launch.

---

## 13. Later (not v1)

Dark mode (reuse tokens, re-check all contrast), Hindi and Tamil UI text (design for 30% longer labels), print stylesheet for the report.
