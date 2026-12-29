# DESIGN: Hisaab

**Status:** Phase 4 baseline
**Companion docs:** `SPEC.md` (behaviour, screens), `TRUST_PRIVACY.md` (claims we may make), `ARCHITECTURE.md` (stack)

---

## 1. What Hisaab is, in design terms

Hisaab reconciles a bank statement with a UPI app statement and explains every difference. *Hisaab* means "account, reckoning". The tagline is **"Hisaab barabar."** (accounts squared, all settled).

People arrive nervous: they are about to hand over financial data and they suspect they are being overcharged. The design's job is to make them feel **safe, in control, and clear-headed**, and to make "it adds up" feel satisfying.

### The four feelings (every design decision serves one of these)

| Feeling | How the UI creates it |
|---|---|
| **Safe** | Plain statements of what we do not collect, a visible Privacy Receipt, delete buttons that are easy to find |
| **Trusted** | Evidence on every result (the original statement line + the rule used); never forcing a match; honest "not supported yet" messages |
| **Clear** | One idea per screen, plain words, big tabular numbers, no jargon |
| **Satisfied** | The "tally" moment: matched items lock together with a quiet, precise animation |

### Design personality

A well-kept ledger book: warm paper, deep green ink, precise lines. Calm and exact, never playful with money. Not generic fintech blue-purple, not neon, not gamified.

---

## 2. Principles

1. **Evidence over assurance.** Show the proof, not a badge saying "secure".
2. **Calm by default.** Colour carries meaning; most of the screen is paper and ink.
3. **Honesty in copy.** Never claim something the system does not literally do (see §11).
4. **Numbers are the hero.** Amounts get the best typography on the page.
5. **Mobile first.** Most users will upload from a phone.
6. **Never colour alone.** Every status has an icon and a text label.
7. **Delight with restraint.** Animation explains (matching, loading, receipts); it never decorates.

---

## 3. Colour

### 3.1 Tokens

| Token | Hex | Use |
|---|---|---|
| `brand-deep` | `#0F4C46` | Headers, logo, trust sections, footer |
| `brand` | `#14796E` | Primary buttons, links, active states |
| `paper` | `#FAF7F0` | Page background (ledger paper) |
| `surface` | `#FFFFFF` | Cards, sheets, modals |
| `line` | `#E4DDCF` | Borders, dividers, ruled lines |
| `ink` | `#1A2422` | Body and heading text |
| `ink-muted` | `#5B6A66` | Captions, secondary text |
| `matched` | `#1F7A4D` | Exact and accepted matches, success |
| `review` | `#D98E04` | Suggested matches and open items (fill only, see note) |
| `review-soft` | `#FBEFD3` | Background of review chips and cards |
| `fee` | `#4A6FA5` | Fee findings (informational, not an error) |
| `fee-soft` | `#E6EDF6` | Background of fee chips |
| `danger` | `#B3402F` | Failed items, errors, destructive actions |
| `danger-soft` | `#F7E3DF` | Error backgrounds |

### 3.2 Rules

- **Marigold (`review`) is a fill colour.** Put `ink` text on it. Never use it as small text on paper (contrast too low).
- **Fees are not errors.** A bank charge is information, so it uses `fee` blue, never red.
- **Red is rare.** Only failed transactions, form errors and delete confirmations.
- **Text pairs:** `ink` on `paper` or `surface`; white on `brand` or `brand-deep`; `ink` on `review`.
- Contrast is approximately WCAG AA for the listed pairs. Verify with a contrast checker before launch.
- **Dark mode:** not in v1. Define everything as CSS variables so it can be added later.

### 3.3 Status language (colour + icon + word)

| Status | Colour | Icon | Label |
|---|---|---|---|
| Exact match / auto | `matched` | check circle | "Matched" |
| Fee-adjusted match | `matched` + `fee` dot | check + rupee | "Matched after fee" |
| Suggested | `review` | question circle | "Please confirm" |
| Open item | `review` | dashed circle | "Needs a look" |
| Fee finding | `fee` | tag | "Bank charge" |
| Failed / error | `danger` | x circle | "Failed" |

---

## 4. Typography

**No third-party font CDNs** (privacy rule in `ARCHITECTURE.md`). Self-host via `@fontsource` packages.

| Role | Font | Notes |
|---|---|---|
| Headings, big moments | **Fraunces** (or Source Serif 4) | Warm, ledger-like. Weights 600 to 700 |
| Body, UI | **Inter** | Weights 400, 500, 600 |
| Money and tables | Inter with `font-variant-numeric: tabular-nums` | Amounts must align in columns |

### Scale (mobile / desktop)

| Style | Size | Use |
|---|---|---|
| Display | 36 / 56 px | Hero headline only |
| H1 | 28 / 40 px | Page titles |
| H2 | 22 / 28 px | Section titles |
| H3 | 18 / 20 px | Card titles |
| Body | 16 px | Default (never below 16 on mobile) |
| Small | 14 px | Captions, chips |
| Amount (large) | 32 / 40 px | Summary numbers, tabular |

Line height 1.5 for body, 1.15 for display. Max line length about 68 characters.

### Money formatting

- Indian grouping: `₹1,23,456.50`. Always show paise when non-zero.
- Credits and debits use a label ("Received", "Paid"), not only +/- or colour.

---

## 5. Layout, spacing, shape

- **Spacing scale:** 4, 8, 12, 16, 24, 32, 48, 64 px.
- **Container:** max width 1120 px on desktop, 16 px side padding on mobile.
- **Radius:** 6 px for inputs and chips, 10 px for cards, 14 px for modals and sheets. Precise, not bubbly.
- **Elevation:** almost none. Cards use a 1 px `line` border, with a soft shadow only on modals and drawers.
- **Breakpoints:** 360 (design baseline), 640, 1024.
- **Tables become stacked cards on small screens.** Never horizontal-scroll a money table.
- **Ruled-paper motif:** faint horizontal lines (`line` at 40 percent) behind hero and empty states, plus an optional thin red margin rule on the left of the hero. Use sparingly, never behind dense data.

---

## 6. Signature visual elements

### 6.1 The Tally (core brand moment)
Two statement fragments, "Bank" on the left and "UPI" on the right, with amounts.
- **Hero animation (about 2 seconds, plays once):** the fragments slide toward each other, connector lines draw between matching rows, a check mark locks in the centre, and the line "Hisaab barabar" fades in.
- **In the app (Reconcile view):** two columns (Bank | UPI) with thin connector lines for each match. Exact matches get a solid `matched` line, suggested ones a dashed `review` line, and open items have no line plus a marigold tag.

### 6.2 Privacy Receipt (trust moment)
Styled like a till receipt: monospace-feeling numerals, torn zig-zag bottom edge, subtle paper texture.

```
HISAAB RECEIPT
------------------------
Rows read ........... 123
Rows kept ........... 123
Original file ....... deleted ✓
Account shown as .... ••••7679
Your data expires ... 28 Dec, 11:42 pm
------------------------
Delete everything now  [button]
```
Values come from real database state (see `SPEC.md` FR-72), never hard-coded.

### 6.3 Evidence highlight
Tapping any result opens the evidence drawer. The original statement line appears with the matched phrase highlighted like a marker stroke (`review-soft`), and below it, in one plain sentence, the rule that produced the result.

### 6.4 Tally ring
A circular progress ring on the dashboard: "108 of 125 tallied". It counts up once on load (about 800 ms). The ring is `matched`, the remainder `review`.

### 6.5 Hisaab mark (logo)
Two overlapping rounded rectangles (the two statements) forming a check mark where they overlap, in `brand-deep` and `brand`. Wordmark "Hisaab" in Fraunces 700. Provide a simple SVG and a one-colour version.

### 6.6 Illustration and imagery
Flat, line-based SVG only (ledger lines, receipts, tick marks). No stock photos, no 3D, no AI-generated people. Everything is SVG so it stays tiny and sharp.

---

## 7. Components

### Buttons
- **Primary:** `brand` fill, white text, 44 px min height (48 on mobile). Hover `brand-deep`.
- **Secondary:** white fill, `brand` border and text.
- **Destructive:** white fill, `danger` border and text; the confirm step is `danger` fill.
- One primary button per screen.

### Chips (status)
Pill, 14 px text, icon + label, soft background + matching dark text (e.g. `review-soft` with `ink`).

### Cards
White surface, 1 px `line` border, 10 px radius, 16 to 24 px padding. Result cards (match groups) show: type chip, amounts, both source lines, and an "Evidence" link.

### Upload zone
Large dashed `brand` border, icon, "Drop your statement here or tap to choose". After drop: file name, detected bank/app badge, and a progress state. The PDF password field appears only when needed, with the note "Used only to open the file. We never store it."

### Row preview table
Flagged rows first. Inline editing on flagged rows only. Each flag shows a plain-language reason ("This balance doesn't follow from the row above"). **Confirm** stays disabled until errors are resolved, with a visible count of what's left.

### Forms
Visible labels (no placeholder-only labels), 16 px inputs, errors in `danger` with an icon and text, focus ring `brand` 2 px with 2 px offset.

### Empty, loading, error states
- **Empty:** ruled-paper background, one line of copy, one action ("Import your bank and UPI statements to start tallying").
- **Loading:** skeleton cards, plus text for long steps ("Reading your statement...").
- **Error:** plain language and a next step. Never show codes or stack traces.

---

## 8. Motion

| Use | Duration | Notes |
|---|---|---|
| Hero tally | about 2 s, once | The one big moment |
| Connector draw | 400 ms | Reconcile view |
| Tally ring count-up | 800 ms | Dashboard load |
| Hover, focus, drawers | 150 to 250 ms | Ease-out |

- CSS and SVG only. No Lottie, no heavy animation libraries (free-tier performance).
- Respect `prefers-reduced-motion`: show the final state instantly.
- No auto-playing loops, no parallax, no confetti.

---

## 9. Accessibility

- Target WCAG 2.2 AA.
- Status is never colour-only (icon + text).
- Every interactive element is keyboard reachable with a visible focus ring; the evidence drawer traps and returns focus.
- Charts have a data-table alternative.
- Touch targets at least 44 px.
- Labels on every input; `aria-live` for upload progress and results.
- Language: English first; structure copy so Hindi and Tamil can be added later.

---

## 10. Pages and content

### 10.1 Landing page (in order)

**1. Hero**
- Headline: **Your bank and UPI statements, finally in agreement.**
- Sub: *Upload both. Hisaab matches every rupee, finds hidden bank charges, and explains anything that doesn't add up.*
- Primary: **Check my statements privately**. Secondary: *See how it works*.
- Trust line under buttons: *No bank login. No OTP. Your original file is never stored.*
- Visual: the Tally animation.

**2. The problem**
- *GPay says ₹10,000. Your bank says ₹9,882. Where did ₹118 go?*
- One short paragraph: UPI settles late, fees and GST are deducted, refunds and failed payments leave gaps, and nobody explains any of it.

**3. How it works (3 steps)**
1. **Upload** your bank statement and your UPI app statement.
2. **Check** the rows we read; fix anything we got wrong.
3. **See** what matched, what didn't, and why, with the original line as proof.

**4. What you get**
Four cards with mini screenshots: *Matched* (every payment paired), *Needs a look* (unmatched items, explained), *Bank charges* (fees and GST found), *Where your money goes* (spending by category).

**5. Try it with sample data**
A button that loads a demo statement pair so people can see real results without uploading anything.

**6. What we store, and what we don't**
The Privacy Receipt visual, with two short columns: *We read* / *We keep* / *We delete*.

**7. Honest scope**
*Works today with HDFC bank statements and Google Pay. More banks and apps are coming.*

**8. FAQ**
Is it safe? Do you ever see my PIN or OTP? Which banks work? How long is my data kept? Can I delete everything? Does AI read my statements?

**9. Footer**
Privacy notice, security page, contact and grievance email, version of the privacy policy.

### 10.2 App screens
Follow `SPEC.md §7` (Landing, Consent and Upload, Row preview and fix, Reconcile results, Dashboard, Categories, Export, Privacy centre). This document defines how they look; the spec defines what they do.

Key patterns:
- **Reconcile results:** summary cards on top (Matched / Please confirm / Needs a look / Bank charges), then segmented tabs. Each group card is expandable into the evidence drawer.
- **Dashboard:** tally ring, spending by category (doughnut in brand tints), fee total, run details (rules version, window, documents).
- **Privacy centre:** live counts, document list with expiry dates, delete controls, audit log, consent history.

---

## 11. Voice and microcopy

**Tone:** a calm, honest accountant friend. Plain words, short sentences, no jargon, no hype, no emojis in the product.

| Instead of | Write |
|---|---|
| "Reconciliation failed" | "We couldn't read this file. Try the Excel version of your statement." |
| "Unmatched transaction" | "We couldn't find this payment in your bank statement." |
| "Invalid balance chain" | "This balance doesn't follow from the row above." |
| "Data sanitised" | "Your original file was deleted after we read it." |
| "Ambiguous match" | "Two payments look identical. Please tell us which is which." |

### Claims rule (important)
Only claim what is literally true and tested. Examples:
- "Your original file is never stored" is allowed only while the code truly never persists it.
- "Deleted after 24 hours" is allowed only once a **scheduled purge** exists (see `TRUST_PRIVACY.md`). Until then say "deleted within 24 hours of your last activity, at the latest when you end the session".
- "Works with HDFC and Google Pay" until that list changes.
- Never write "bank-grade security", "100 percent safe", or "AI-powered" (v1 uses no AI).

---

## 12. Tailwind implementation

```js
// tailwind.config.js (Tailwind 3)
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: "#14796E", deep: "#0F4C46" },
        paper: "#FAF7F0",
        surface: "#FFFFFF",
        line: "#E4DDCF",
        ink: { DEFAULT: "#1A2422", muted: "#5B6A66" },
        matched: "#1F7A4D",
        review: { DEFAULT: "#D98E04", soft: "#FBEFD3" },
        fee: { DEFAULT: "#4A6FA5", soft: "#E6EDF6" },
        danger: { DEFAULT: "#B3402F", soft: "#F7E3DF" },
      },
      fontFamily: {
        display: ["Fraunces", "Georgia", "serif"],
        sans: ["Inter", "system-ui", "sans-serif"],
      },
      borderRadius: { chip: "6px", card: "10px", sheet: "14px" },
    },
  },
};
```

Self-host fonts: `npm i @fontsource-variable/inter @fontsource-variable/fraunces`, imported in `main.tsx`. Add `tabular-nums` (Tailwind utility) on every money element.

---

## 13. Performance and privacy constraints

- No third-party scripts, analytics, fonts or embeds on app pages.
- Landing page target: under 150 KB of JS, hero visual is inline SVG plus CSS animation.
- Images: SVG only in v1; if any raster is added, WebP and lazy-loaded.
- Free-tier hosting cold starts: show a friendly "Waking up the server..." state instead of a blank screen.

---

## 14. Do and don't

| Do | Don't |
|---|---|
| Show the source line with every result | Say "trust us" |
| Use paper, ink, one green, one marigold | Add gradients, glassmorphism or neon |
| Put amounts in big tabular numerals | Colour amounts red and green only |
| Say what is not supported yet | Imply every bank works |
| Make delete obvious | Hide privacy controls in settings |
| Animate the match moment | Animate everything |

---

## 15. Open items

- Final logo mark drawing (SVG).
- Hindi and Tamil copy pass.
- Whether to add dark mode after v1.
- A short usability test with 3 to 5 real users on a phone before launch.
