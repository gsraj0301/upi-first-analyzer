# RULES — Deterministic Rule Catalog

**Project:** UPI-First Finance Analyzer (working title)
**Status:** Phase 0 baseline (locked 2026-12-26)
**Related:** `ARCHITECTURE.md`, `SPEC.md`, `TRUST_PRIVACY.md`, `PHASE.md`, `MEMORY.md`

This document is the single source of truth for every deterministic rule that transforms, validates, matches, explains, classifies fees, or categorises transactions. Implementation must match this catalog; a change to any rule requires a ruleset version bump and test updates.

---

## 1. Invariants

1. **Money is integer paise.** Parse `str → Decimal → int`, format via `format_inr(paise)`. No floats anywhere in money logic. Amounts are stored positive with an explicit `direction` (`debit|credit`).
2. **Dates are IST calendar dates (`datetime.date`).** Time (where present) is IST. No naive `now()` inside rules.
3. **Pure functions.** Rules take canonical records/params and return results; no DB, HTTP, filesystem, environment, randomness, or AI.
4. **Evidence is mandatory.** Every group, open item, fee finding and category assignment carries rule ID, rule version, source transaction(s)/row(s), quote/explanation, and arithmetic where applicable.
5. **Never force a match.** Only unambiguous rule outcomes are `auto`. A tie or partial evidence becomes `suggested` or `open`; nothing is silently dropped.
6. **Deterministic ordering and tie-breaks** are specified per rule. Re-running the same inputs with the same ruleset version produces identical output.
7. **Owner isolation precedes all rules.** Rules never see or mix transactions from other owners/documents.
8. **Masked data stays honest.** Masked/partial refs never become `ref_quality=full`; masked evidence is quoted as-is and never expanded.

---

## 2. Versioning and IDs

| Item | Format | Initial |
|---|---|---|
| Ruleset version | date-based string | `1.0` (config `RULESET_VERSION`) |
| Normalization rules | `N01`–`N11` | — |
| Validation rules | `V01`–`V09` | — |
| Matching rules | `M1`–`M5` | — |
| Open-item reasons | `O01`–`O10`, fallback `O99` | — |
| Fee rules | `F01`–`F11` | — |
| Category taxonomy | `CAT-xx` ids, system keywords `C-xxxx` | — |

Every persisted `match_groups.rule_id` / `evidence.rule_explanation` includes the ruleset version implicitly via the run; `parser_id` + `parser_version` are stored on documents. Rule changes bump `ruleset_version` and update golden answer keys.

Run parameters (`window_days` default 2, `refund_window_days` default 14, `fuzzy_threshold` default 85, `gst_rate` = 18%) are recorded with the run.

---

## 3. Processing rules

### 3.1 Normalization (N)

| ID | Rule | Specification |
|---|---|---|
| **N01** | Date parsing | Accepted: `DD/MM/YY(YY)`, `DD-MM-YYYY`, `DD Mon YYYY`, `DD Mon, YYYY`, `DD Mon, YY`, ISO `YYYY-MM-DD`, Excel serial dates (1900 system, bound by statement period sanity). Day-first for Indian statements. Unparseable → row error `N01_unparsed_date`. |
| **N02** | Amount → paise | Strip `₹`, `Rs`, `INR`, spaces, commas (Indian grouping); parentheses = negative; trailing `DR`/`CR`, `D`/`C`; leading `+`/`−`. Two decimals max; round half-up only if >2 decimals. `str → Decimal → int(paise)`. Unparseable/zero/negative → `N02_unparsed_amount`; zero-amount rows are flagged and skipped from matching. |
| **N03** | Direction | Bank: withdrawal column > 0 → debit; deposit column > 0 → credit; single amount column → suffix/sign/DR-CR column rules. Both withdrawal and deposit populated is a conflicting-direction error (`V07`); neither populated (or single amount without suffix/sign/DR-CR) → `N03_missing_direction`. UPI: `Paid to`/`Self transfer to` → debit; `Received from` → credit; explicit `DEBIT`/`CREDIT` cell overrides; detail words `debit`/`credit` recognised; no marker → `N03_missing_direction`. |
| **N04** | Channel | From narration prefix/segment (case-insensitive, delimiters `- / : space`): `UPI`, `NEFT`, `IMPS`, `RTGS`, `POS`, `ATM`, `CARD`, `ACH`, `IB BILLPAY`/`BILLPAY`, `CASH`, `INT`/`INTEREST`. Fee-like narration (longest match over F01–F08 tokens, no VPA/counterparty) → `CHARGE`; UPI prefix always wins over embedded words. Otherwise `OTHER`. |
| **N05** | Narration tokenization | Uppercase; split on `[-/:|,;]` and whitespace; keep raw narration untouched; produce tokens plus cleaned segments. Handles hyphen-delimited HDFC, slash-delimited variants, and concatenated GPay text. |
| **N06** | Reference extraction | Candidate refs come from the ref cell and narration tokens; best quality wins (`full` > `partial` > `masked` > `none`). Full: 12-digit numeric RRN or 16–22 alphanumeric UTR containing at least one letter and one digit. Masked: any token containing `*` plus a digit → `ref_quality=masked` (raw token kept for display; warn `ref_masked`; never treated as full). Partial: ellipsis markers (`…`/`...`) plus a digit, or 4–11 digit runs that are not dates → `partial`. Otherwise `none`. UPI ref cell `UPI reference number: <ref>` strips the label; masked → warn, missing → warn `ref_missing`, never full when masked. |
| **N07** | VPA extraction | Regex `[A-Za-z0-9._*]+@[A-Za-z0-9]+(?:\.[A-Za-z0-9]+)*` (hyphen intentionally excluded so hyphen-delimited narrations keep name segments intact). Masked VPAs containing `*` are kept as raw display but never used for matching. |
| **N08** | Counterparty | Bank narration: segments after the channel up to the first special token (VPA/ref/IFSC/date/amount); if the first special immediately follows the channel, fallback spans channel→last special; remarks are segments after the last special; bank-code segments between VPA and ref are special. GPay: text after `Paid to`/`Received from`/`Self transfer to` up to amount or VPA. Normalized for comparison by: uppercase, strip punctuation, collapse spaces, strip trailing legal suffixes (`PRIVATE LIMITED`, `PVT LTD`, `LIMITED`, `LTD`, `LLP`, `INC`) for fuzzy comparison only; original display preserved. |
| **N09** | App status | GPay: default `success`; text markers `failed`/`declined` → `failed`; `pending`/`in progress` → `pending` (detail + remark combined). Refund detection: `refund`/`reversal` in remark or detail → `txn_type=refund`; `Self transfer` → `self_transfer`; else `payment`. Bank side `txn_type=other`, `app_status` null. |
| **N10** | Linked-account hint | GPay `Paid by <Bank> <last4>` → source hint; `Paid to <Bank> <last4>` on received rows → destination hint; card hint (`| RuPay credit card`, `credit card`/`debit card` wording) → `card:<slug>` after stripping the masked last-4. Canonical hints: `bank:<slug>:<last4>` (slugs e.g. `hdfc`, `bank_of_india`, `sbi`, `icici`, `axis`), `card:<slug>` (e.g. `card:sbi`); absent → `null`; unrecognised/hint present but no match → `unknown` plus `N10_unknown_bank_hint` warn (never guessed). |
| **N11** | Fee flag (pre-pass) | Bank-side debit rows whose narration matches anchored F01–F08 tokens and whose channel is `CHARGE`/`OTHER` (never `UPI` rows, never rows with a full ref, never `@`/VPA narrations) get a tentative fee candidate stored as `NormTxn.fee_candidate_type` (final classification in §6). Pattern match is case-insensitive; longest matching pattern wins, catalog order breaks ties. N11 never sets `is_fee`. |

### 3.2 Validation (V)

| ID | Severity | Rule |
|---|---|---|
| **V01** | error | Required fields parse: date, direction, positive amount, narration non-empty. |
| **V02** | warn | Date sanity: not before statement period start; piecewise settlement tolerance allows up to 1 day after statement period end (`period_end + 1 day`); not before 2000 or after current year+1. |
| **V03** | warn | In-document duplicate: identical (date, direction, amount, normalized narration, ref) — later occurrences flagged; never auto-delete. |
| **V04** | error | Balance chain (bank): `prev_balance − debit + credit = balance_after` (exact paise); opening balance metadata anchors the first row. On mismatch, flag the row with `expected` vs `actual`. |
| **V05** | warn | Opening balance missing from file metadata (chain starts from first row's closing balance; cannot verify first row), or a row's closing balance cell is unparseable (`balance_unavailable`). |
| **V06** | warn | Dates not monotonic non-decreasing in file order. |
| **V07** | error | Conflicting direction: bank row has both withdrawal and deposit populated (`conflicting_direction`). Missing/ambiguous direction is `N03`, not `V07`. |
| **V08** | error | File caps exceeded (rows > 5 000, pages > 200, size > 10 MB) — file-level reject. |
| **V09** | warn | App totals vs bank totals sanity (only when both documents exist and periods overlap): sum/debit totals differ beyond tolerance → informational warning on run setup, never blocks. |

Row checks are stored in `import_rows.checks_json` as `{rule_id, code, severity, message, fields[]}` where `rule_id` is the catalog ID (`N01`–`N11`/`V01`–`V09`), `code` is the semantic code (e.g. `unparsed_date`, `balance_mismatch`, `ref_masked`, `duplicate_row`, `conflicting_direction`, `totals_mismatch`) and `severity` is `warn` or `error` (see SPEC §9.1). Any row with a check is `flagged`; `confirm` requires zero remaining `error` rows (fixed rows revalidate; skipped rows are excluded). Validators are pure functions returning checks keyed by 0-based row index; the pipeline merges them without mutating frozen rows.

---

## 4. Matching pipeline

### 4.0 Pre-partition (P0, before any matching)

For the UPI document, partition all normalized txns into:
1. **Excluded — failed/pending** (`app_status in {failed, pending}`): never matched. Each yields open item O01/O02 with explanation.
2. **Excluded — external linked account/card**: `linked_account_hint` present and does not match the reconciled bank document's account (institution+last4 or card or other institution). These yield O03 (`other_linked_account`). Rows with no hint or matching hint remain eligible.
3. **Fee candidates** on the bank side are tagged per N11/F rules (they do not enter fee-adjusted matching unless F rules confirm).
4. **Eligible** = remaining successful UPI txns and remaining bank txns (non-fee). Bank fees never participate in matching but may enable M2 arithmetic when documented by F rules.

For direction compatibility: UPI `payment` and `self_transfer` map to debit side; UPI `refund` maps to credit side (and can trigger M4).

### 4.1 Pass order (fixed)

| Pass | Rule | Outcome if satisfied |
|---|---|---|
| P1 | **M1** `exact_reference` | group `exact`, `auto` |
| P2 | **M2** `fee_adjusted` | group `fee_adjusted`, `auto` only with full-ref + exact arithmetic; else `suggested` |
| P3 | **M4a** `refund_pairing` (original already matched) | group `refund`, `auto` if ref links, else `suggested` |
| P4 | **M5** `amount_date_party` | group `likely`, `suggested` (unique candidate only) |
| P5 | **M4b** `refund_pairing` re-check (after P4 matches originals) | group `refund`, `auto` if ref links, else `suggested` |
| P6 | **M3** `batch_settlement` | group `batch`, `suggested` |
| P7 | **O-rules** | leftover bank/UPI txns → open items with reason codes |

**Consumption:** each eligible transaction can belong to at most one group. Auto outcomes consume members at their pass. Suggested outcomes also reserve their members; if the user rejects a suggestion, its members are shown as open items in that run (no automatic re-run). Passes never reuse consumed transactions.

**Deterministic ordering:** within a pass, process bank transactions sorted by `(txn_date, amount_paise, transaction_id)`; candidates sorted by `(−score, upi_date, transaction_id)`. For M1/M2 when duplicate keys exist, pair by sorted order; if ambiguity remains after sorting (same amount/ref/date duplicate rows on both sides), create separate groups pair-wise in sorted order only when cardinalities match; otherwise leave as ambiguous (O08) — never guess.

### 4.2 M1 — `exact_reference`

**Conditions (all):**
- Both txns unconsumed, eligible.
- `bank.ref_quality == upi.ref_quality == full`, digit-normalized refs equal (12-digit UPI RRN, or matching UTR for NEFT/IMPS where both sides carry a full UTR).
- `bank.amount_paise == upi.amount_paise`.
- Direction compatible (debit↔payment/self_transfer; credit↔received/refund).
- `abs((bank.txn_date − upi.txn_date).days) <= window_days` (default 2).
- Neither side already fully consumed by another txn with same ref/amount/date (cardinality check above).

**Outcome:** `exact`, `auto`. Score = 100. Explanation: `"Same UPI reference <ref>; amount ₹X matches; dates within N day(s)."` Evidence quotes both raw lines.

**Non-goals:** never use partial/masked refs here; never match fees.

### 4.3 M2 — `fee_adjusted`

Purpose: a bank amount that is lower (debit) or lower/higher (credit settlement) than the app amount by exactly `fees + GST`, where the fee is explained by an F-rule finding or a visible fee component.

**Conditions (all):**
- Both txns unconsumed, eligible, direction compatible, `abs(Δdate) ≤ window_days`.
- A fee component is known: either the bank narration contains an F01–F08 anchored fee token (for merchant/fee-bearing contexts) or a linked F-finding exists for this arrangement; for v1 individual accounts this is rare and only triggers with real fee evidence.
- Arithmetic exact to the paise: for debit, `bank.amount_paise == upi.amount_paise − fee_paise − gst_paise` (fee > 0, gst = `gst_18(fee)` unless explicit GST line gives another exact value); for credit-side settlements, `abs(bank.amount_paise − (upi.amount_paise − fee_paise − gst_paise)) == 0`.
- Identity link: full refs equal, **or** unique (amount-after-fee, date-window, counterparty fuzzy ≥ threshold) with no other candidate.

**Outcome:**
- Full-ref + exact arithmetic + documented fee → `fee_adjusted`, `auto`, score 98; explanation includes the arithmetic (`app ₹X − fee ₹F − GST ₹G = bank ₹Y`).
- Without full ref, or fee only inferred → `fee_adjusted`, `suggested`, score ≤ 92.

**Evidence:** both lines + fee arithmetic + fee rule ID (Fxx) that explained the fee component, or explicit note that fee is inferred and needs confirmation. If arithmetic is not exact (`|difference| > 1 paise` tolerance), do not match — leave to O06.

### 4.4 M4 — `refund_pairing`

Purpose: recognise refunds/reversals and link them to the original purchase group when possible.

**Conditions:**
- A bank credit and a UPI refund/received row, or a bank credit + fee-adjusted relationship, within `refund_window_days` (default 14) of the original group's debit date.
- **Refund-to-bank match:** (a) same full ref → `refund` group `auto`; or (b) same amount, same direction (credit), counterparty fuzzy ≥ threshold, unique candidate → `refund` group `suggested`.
- **Link to original:** if an already-matched original debit group exists for the same counterparty/VPA/ref within `refund_window_days` and amount equals (or is within fee-adjusted relation), the refund group records the original group in `calc_json` and shows `"refund of <original date> ₹X"` in the explanation.
- If no original exists yet (e.g., refund references a purchase from a previous statement), the refund group still forms on (a)/(b); original link is noted as unavailable.

**Outcome:** `refund`; `auto` only for full-ref equality; otherwise `suggested`.

### 4.5 M5 — `amount_date_party`

**Hard filters:** both unconsumed, eligible, same direction, `abs(Δdate) ≤ window_days`.

**Candidate strength (must have at least one strong non-amount signal):**
- Counterparty fuzzy similarity ≥ `fuzzy_threshold` (85) on normalized names (RapidFuzz `WRatio`/`token_set_ratio`; strip legal suffixes), or
- VPA local part equal (non-masked VPAs), or
- Ref suffix/partial match (`ref_quality=partial` and last 4 visible digits align, or masked refs whose visible prefix+suffix pattern align) — supporting signal only, enough alone only with amount+date+party equally unique? (No: partial/masked ref evidence alone is NOT sufficient; it must accompany fuzzy party or be unique with exactly one candidate and no conflicting candidate; document as supporting boost.)
- Date distance contributes only as tie-breaker.

**Candidate set and uniqueness:** For each unconsumed bank txn, build the set of eligible UPI txns with equal amount, same direction, within window, and at least one strong signal above. It must have **exactly one** candidate, AND the reverse candidate set for that UPI txn must also be exactly one. Only then create a `likely` suggested group.

**Score:** 100 if strong signal(s) all agree (party ≥ threshold + VPA/ref suffix agree); otherwise weighted: `0.7 × party_similarity + 0.2 × date_closeness + 0.1 × ref_support` (normalized 0–100, deterministic). Score stored and shown; status remains `suggested`.

**Failure handling:**
- ≥ 2 equally valid candidates on either side → no group; emit O08 `ambiguous_candidates` for the bank row and all candidate UPI rows (or vice versa), with candidate IDs in evidence (user sees and accepts/rejects nothing automatically; manual linking is backlog).
- Candidate exists but not unique due to duplicate rows → O08.

**Outcome:** `likely`, `suggested`, explanation like `"Amount ₹X matches; same direction; date gap 0 day(s); counterparty 'AMRIT MEDICARE PRIVA…' ↔ 'AMRIT MEDICARE PRIVATE LIMITED' similarity 93 ≥ 85; unique candidate."`

### 4.6 M3 — `batch_settlement` (suggested only)

Purpose: one bank credit equals the sum of several UPI credits minus fee/GST (aggregator/merchant settlement). Implemented for future merchant mode; in v1 only triggers on explicit settlement-like bank credits.

**Conditions:**
- Bank credit narration contains an anchored settlement hint token: `SETTLEMENT`, `PAYOUT`, `SETTLE`, `AGGREGATOR`, `PG`, `PSP`, `PAYMENT GATEWAY`, `RAZORPAY`, `PAYU`, `CASHFREE`, `BILLDESK`, `INSTAMOJO` (token boundaries).
- Candidate members: unconsumed UPI credit-side txns (payments received/settled refs) with `|Δdate| ≤ window_days` (or configured settlement window), count ≤ 12.
- Exact subset arithmetic: `Σ(member amounts) − fee − gst == bank credit amount` (fee from F07/known fee or zero when no fee evidence; GST = `gst_18(fee)`).
- Smallest-cardinality subset wins; if multiple subsets tie → do not group (O08).

**Outcome:** `batch`, `suggested` (never auto). Evidence lists every member txn quote and the arithmetic; explanation names fee/GST if present.

### 4.7 Group semantics summary

| type | status | trigger |
|---|---|---|
| `exact` | `auto` | M1 |
| `fee_adjusted` | `auto` or `suggested` | M2 |
| `refund` | `auto` (full ref) or `suggested` | M4 |
| `batch` | `suggested` | M3 |
| `likely` | `suggested` | M5 |
| `open` | n/a | O-rules |

`auto` groups count as reconciled; `suggested` count as pending until user accepts; rejected suggestions become open items in that run. Open groups always carry exactly one `reason_code`.

---

## 5. Open-item classification (O)

Applied in P7 to every unconsumed eligible transaction, in this priority order:

| ID | Reason code | Condition |
|---|---|---|
| **O01** | `app_failed` | UPI row with `app_status=failed` (pre-partitioned; no matching). |
| **O02** | `app_pending` | UPI row with `app_status=pending` (pre-partitioned). |
| **O03** | `other_linked_account` | UPI row linked to a different account/card than the reconciled bank account (pre-partitioned). Explain the hint (`paid from another linked account`/`received into another linked account`/`credit card`). |
| **O04** | `bank_charge` | Bank debit classified as fee/charge by F rules → represented as fee finding, not a mismatch. Listed here only as a pointer in stats. |
| **O05** | `bank_missing_in_app_other_channel` | Bank row with `channel != UPI` and not a fee (NEFT/IMPS/POS/ACH/BILLPAY/CARD/ATM/CASH/interest). Expected not to appear in a UPI app statement. |
| **O06** | `amount_diff_ref_match` | Remaining bank+UPI pair within `window_days`, direction compatible, with matching full refs or 100% ref support, but amounts differ and no fee explanation is exact, and the match is unique in both directions → open for review; evidence shows both amounts and `difference = ₹D`. |
| **O07** | `date_out_of_window` | Remaining bank+UPI pair with equal amount, direction compatible, unique in both directions, strong party/VPA/ref evidence, and `window_days < abs(Δdate) <= max(refund_window_days, 7)` → open for review with day gap shown. |
| **O08** | `ambiguous_candidates` | M5 found ≥ 2 equally plausible candidates, or tie in M3 subset sum; evidence lists candidates. |
| **O09** | `app_missing_in_bank` | Remaining eligible UPI success txn (payment/refund) not matched to this bank account. Explanation: may have used another bank account, or bank has not posted it. |
| **O10** | `bank_missing_in_app` | Remaining bank UPI txn (debit/credit) not matched in the app statement. Explanation: may have been made via another UPI app or the app statement is incomplete. |
| **O99** | `unknown` | Fallback only if a row cannot be classified (should not occur; logged as bug in tests). |

Priority: O01/O02/O03 from pre-partition; then O04 for fee rows; then O06/O07/O08 (evidence-based) before O09/O10 plain unmatched; else O99. Each open item persists as a `match_groups` row (`type=open`, `reason_code`, status `auto`) with one member and evidence explanation (no rule match required beyond classifier ID).

---

## 6. Fee rules (F)

### 6.1 Common matching mechanics

- Applies to **bank-side debits** only (never credits, never UPI payment rows).
- Narration is uppercased and segmented on non-alphanumeric separators; patterns are matched on **whole tokens/segments** (anchored), never substrings inside names or VPA/handle strings. (`AMB` inside a counterparty name is NOT a match; sample lesson.)
- Guard: narration must have no VPA (`@`) and no UPI ref pattern, and channel must be `CHARGE` or `OTHER` (N04).
- Per-rule `gst_expected` flag controls whether an 18% GST expectation is computed. GST pairing always requires an explicit GST line (F09) or exact arithmetic evidence; missing GST is reported as "GST not found in this statement" — never fabricated.
- Recurrence is computed within the document (or across the owner's bank documents in the same run only): nearest prior same `fee_type` within `30 ± 3`, `90 ± 5`, or `365 ± 10` days. Recurrence is explanatory and boosts confidence; it never creates a finding without a keyword match.

`gst_18(fee_paise) = round_half_up(fee_paise * 18 / 100)` in integer paise.

### 6.2 Catalog

| ID | fee_type | Anchored tokens (examples) | Direction | GST expected | Typical recurrence |
|---|---|---|---|---|---|
| **F01** | `sms_alert_charge` | `SMS`, `SMS ALERT`, `ALERT`, `MSG CHRG`, `ALERT CHRG` | debit | yes (18%) | monthly |
| **F02** | `min_balance_penalty` | `MIN BAL`, `MINBAL`, `AMB`, `AMB CHRG`, `AVG BAL`, `AVERAGE BAL`, `NON MAINT`, `MINIMUM BALANCE`, `PENAL` | debit | no (penalty) | quarterly/monthly |
| **F03** | `debit_card_fee` | `DEBIT CARD`, `CARD FEE`, `CARD ANNUAL`, `ANNUAL FEE`, `CARD RENEWAL`, `CARD REISSUE`, `CARD REPLACE`, `CARD ISSUE` | debit | yes | annual |
| **F04** | `statement_passbook_charge` | `STMT`, `STATEMENT`, `PASSBOOK`, `DUPLICATE STMT`, `ADDRESS UPDATE`, `ADDRESS CHANGE` | debit | yes | per request |
| **F05** | `mandate_bounce` | `ECS RETURN`, `NACH RETURN`, `MANDATE FAIL`, `MANDATE RETURN`, `AUTOPAY FAIL`, `UMRN` + return context, `BOUNCE` (with ECS/NACH/mandate context) | debit | yes | per event |
| **F06** | `cheque_return` | `CHQ RETURN`, `CHEQUE RETURN`, `CHQ BOUNCE`, `CHEQUE BOUNCE`, `I/W CHQ`, `O/W CHQ`, `CLG RETURN` | debit | yes | per event |
| **F07** | `pg_settlement_fee` | `PG CHRG`, `PG FEE`, `PSP`, `SETTLEMENT FEE`, `PAYMENT GATEWAY`, `CHARGEBACK`, `MDR` | debit | yes | monthly/per event |
| **F08** | `cash_branch_service_charge` | `CASH DEP`, `CASH WDL`, `BRANCH CHRG`, `CHQ BOOK`, `CHEQUE BOOK`, `LOCKER`, `ATM CHRG` | debit | yes | per event/annual |
| **F09** | `gst_on_fee` | `GST`, `CGST`, `SGST`, `IGST`, `GST CHRG` | debit | explicit | pairs with fee |
| **F10** | `fee_plus_gst_pair` | derived: F01–F08 finding + nearest explicit F09 GST finding within ±3 days; confirmed when `abs(gst_paise − gst_18(fee_paise)) <= 1`, otherwise suspected/paired for review | debit | — | same cycle |
| **F11** | `suspected_charge` | charge-ish anchored token (`CHRG`, `CHARGE`, `FEE`, `PENAL`, `FINE`, `DEDUCTION`) on debit/channel `CHARGE`/`OTHER` not matched above, OR small recurring fee-like debit with charge token | debit | computed only if explicit GST line | variable |

### 6.3 Pairing & statuses

- Single fee finding: `status=confirmed` when catalog keyword + guard satisfied and (GST expected = no OR pair found OR statement has no GST line and explanation says GST not found). If `gst_expected=yes` and no GST line exists anywhere nearby, keep `confirmed` for the fee but note `"GST component not present in this statement"`.
- F10 pair: links the nearest explicit GST line within ±3 days and references both txns; `status=confirmed` when GST is within ±1 paise of 18%; otherwise `status=suspected` with `expected_gst_paise` vs `actual`.
- F11 always `suspected` until the user confirms; explanation asks `"This looks like a bank charge but isn't in our catalog — confirm or ignore."`
- Fee transactions are categorised as `bank_fees` (C-precedence 2), never counted as spend categories. They also do not appear as plain open items (O04).

### 6.4 Explanations (templates)

- F01 + GST example: `"₹59 looks like an SMS/alert charge (matched 'SMS ALERT' token, debit, monthly). GST 18% = ₹10.62; paired GST line found — total charge ₹69.62."`
- F02: `"₹500 penalty for minimum balance/AMB ('AMB CHRG' token). Penalties usually carry no GST."`
- F11: `"Narration contains 'CHARGE' but no known fee pattern and no matching UPI payment — possibly an unexplained bank charge."`

---

## 7. Category taxonomy and rules

### 7.1 System taxonomy (17 categories)

| id | Label |
|---|---|
| `food_dining` | Food & Dining |
| `groceries` | Groceries |
| `transport_fuel` | Transport & Fuel |
| `bills_utilities` | Bills & Utilities |
| `rent_housing` | Rent & Housing |
| `shopping` | Shopping |
| `health` | Health |
| `entertainment_subscriptions` | Entertainment & Subscriptions |
| `education` | Education |
| `travel` | Travel |
| `transfers_people` | Transfers to People |
| `cash_atm` | Cash & ATM |
| `bank_fees` | Bank Fees & Charges |
| `investments_savings` | Investments & Savings |
| `income_salary` | Income & Salary |
| `refunds` | Refunds |
| `other` | Other |

### 7.2 Seeds (non-exhaustive, lowercase; stored as a versioned data table, not code)

food_dining: swiggy, zomato, restaurant, cafe, coffee, dinner, lunch, breakfast, bakery, dominos, kfc, mcdonald, pizza, eatery, dhaba, sweets, juice, tea stall, food court
groceries: bigbasket, bigbazaar, grocer, blinkit, zepto, dmart, grocery, groceries, kirana, supermarket, instamart, jiomart, spencer, more retail, vegetables, milk, dairy, provision
transport_fuel: uber, ola, rapido, metro, fuel, petrol, diesel, hp petrol, indianoil, bharat petroleum, bpcl, iocl, shell, fastag, toll, parking, cab, auto rickshaw
bills_utilities: electricity, bescom, mseb, tneb, tata power, adani electricity, gas, lpg, broadband, airtel, jio, vodafone, vi recharge, bsnl, dth, water bill, municipal, postpaid, recharge
rent_housing: rent, landlord, housing society, society maintenance, maintenance, no broker
shopping: amazon, flipkart, myntra, ajio, meesho, nykaa, lifestyle, shoppers stop, reliance trends, decathlon, croma, reliance digital, vijay sales, amazon pay, tatacliq, snapdeal
health: apollo, pharmacy, pharma, medical, medicare, hospital, clinic, doctor, diagnostic, netmeds, pharmeasy, 1mg, dental, lab
entertainment_subscriptions: netflix, spotify, hotstar, prime video, disney, sony liv, zee5, bookmyshow, pvr, inox, gaming, youtube premium, google one, subscription
education: school, college, university, tuition, course, udemy, coursera, byju, unacademy, exam fee, library, coaching
travel: irctc, make my trip, makemytrip, goibibo, yatra, cleartrip, hotel, oyo, airbnb, flight, airline, indigo, vistara, airport, holiday, homestay
cash_atm: (channel defaults; keywords atm, cash withdrawal, nwd, cdm, cash deposit)
bank_fees: (fee findings & channel CHARGE only)
investments_savings: zerodha, groww, upstox, angel one, paytm money, indmoney, 5paisa, icici direct, hdfc securities, mutual fund, mutualfund, sip, nps, ppf, elss, recurring deposit, fixed deposit, gold bond
income_salary: salary, payroll, stipend, wage, arrear, bonus, interest credit, dividend
refunds: refund, reversal, cashback, moneyback
transfers_people: (default rule only)

Keyword matching: normalize text (uppercase → lowercase, punctuation → space) from `counterparty`, then `remarks`, then cleaned narration (excluding ref/VPA tokens). A keyword matches if it is a whole token OR (length ≥ 4 and appears as a substring inside a token, covering concatenated display names). Multiple matches: longest matched keyword wins; tie → taxonomy order. Category-type rule ID like `C-0007 (shopping: flipkart)` is stored in `transactions.category_rule` for evidence.

### 7.3 Precedence (first match wins)

1. **User override** (`category_source=user`) — always kept; never recategorised by rules/runs.
2. **Fees** — `is_fee`, fee finding, or channel `CHARGE` → `bank_fees`.
3. **Refunds** — `txn_type=refund` (`REFUND-TYPE`) or a refund token (`refund`, `reversal`, `cashback`, `moneyback`; evidence `REFUND-TOKEN`) in counterparty/remarks/narration → `refunds`.
4. **Income keywords** — credit rows with salary/payroll/etc. → `income_salary` with descriptive evidence `C-xxxx (income_salary: keyword)` (only if keyword matches, otherwise fall through).
5. **Channel defaults** — ATM/CASH → `cash_atm` (`CHANNEL-CASH`); `CHARGE` → `bank_fees` (already step 2, `FEE-PRECEDENCE`).
6. **User rules** (`user_category_rules`) — checked per field in order counterparty → narration → vpa; within each field, sorted by `priority ASC`, then pattern length DESC, then created_at, using the same keyword semantics; rule ID `U-<id>`.
7. **System keyword rules** (§7.2) on counterparty → remarks → narration; evidence is descriptive, e.g. `C-0007 (shopping: flipkart)`.
8. **UPI P2P default** — channel `UPI`, txn_type in `{payment, self_transfer}` and no business-indicator token/prefix in counterparty (indicators: `LIMITED, LTD, PVT, PRIVATE, LLP, INC, TECHNOLOGIES, TECH, SERVICES, SOLUTIONS, ENTERPRISES, TRADERS, TRADING, STORE, MART, SHOP, HOTEL, RESTAURANT, PHARMA, LABS, HOSPITAL, CLINIC, PAYMENTS, PAY, TELECOM, BROADBAND, INSTITUTE, ACADEMY, SCHOOL, COLLEGE, SOCIETY, BANK, MERCHANT`; a token of length ≥4 that is a prefix of an indicator also counts) → `transfers_people` (`UPI-P2P-DEFAULT`).
9. **Fallback** → `other` (`FALLBACK-OTHER`).

System keyword list changes require a ruleset version bump. The Phase 3a initial ruleset `1.0` contains the seeds and indicators listed above. User rules are data and may be added anytime. AI is never used for categories.

---

## 8. Reference example (sample-derived, for golden alignment)

Input: HDFC statement Nov 2026 (123 rows) + GPay statement Nov 2026 (125 txns) — from manual analysis.
- Bank: 114 UPI DR, 1 UPI CR, 4 NEFT (3 CR/1 DR), 1 IMPS CR, 1 POS DR, 1 ACH DR, 1 IB BILLPAY DR; balance chain 0 mismatches.
- UPI: 116 paid, 8 received, 1 self-transfer; hints: 112 from reconciled HDFC account, 8 receipts + 2 paid via another linked bank account, 3 via a card.
- Expected with full refs (unmasked original): **M1 exact = 112** (all same-day, exact amount).
- With masked bank refs (shared copy): **M5 likely = 112** (same-day, exact amount, counterparty fuzzy ≥ 85, unique).
- Open: 2 bank-only UPI debits → O10; 1 bank-only UPI credit → O10; 8 non-UPI bank rows → O05; 13 external GPay rows → O03; 0 fees → no F findings.
- Category sanity: health (Medicare/Arogyasiddhi), shopping (Flipkart/Amazon Pay Gift Card), food_dining (LAFRAISE breakfast remark), transfers_people (Yuvaraj, Kasi Nathan), others per rules.

---

## 9. Changing rules

1. Update this document with the rule change and rationale.
2. Bump `RULESET_VERSION` (e.g., `1.0` → `1.1`) and any parser version if processing changed.
3. Update synthetic scenarios/answer keys and add regression fixtures for the new case.
4. All golden tests must pass with zero expectation drift; any intentional drift is documented in the PR/commit notes and in `MEMORY.md`.
5. Old runs keep their recorded `ruleset_version`; new runs use the new one. No silent retroactive re-evaluation of stored results.
