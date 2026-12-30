# Before you use this for regulated records

Software does not make a company compliant, and this software is not certified. ISO 13485 clause 4.1.6 requires you to validate it for your intended use, in your environment, before first use and after changes. Buy and work from your own copy of the standard.

## Controls and the tests that exercise them

| Control | How it works | Test |
|---|---|---|
| Unique users, lockout, session timeout | 30 min idle, 12 h maximum, 5 failed attempts lock for 15 min | `http.test.js` (timeouts not automated) |
| Electronic signature | Password again at each signature; name, time, meaning and a hash of the content are stored | `chain.test.js`: author cannot approve |
| Independent approval | Anyone who wrote the revision is refused | same |
| Audit trail | Append-only at database level, chained by hash | append-only; audit chain |
| Record lock and revisions | Approved content cannot change; a new revision replaces it on approval | revision replaces the old one |
| Stock and genealogy | Append-only ledger | ledger equals stock; lot traces both ways |
| Release control | One function decides lot status | rejected inspection, rework and release |
| Confidential records | Recruitment and health records need edit rights in HR or an explicit grant | restricted records |

| Role-based access | Six rights per department or function, checked on the server at every request; role changes are logged with who they affect | `output.test.js` |
| Printed copies | Status, revision, copy number, user and time on each PDF; logged | `output.test.js` |
| Regulatory requirements, change check and deadlines | Chosen from market, class and properties; a submission, certificate or report cannot be signed with gaps or a missing reason | `regulatory.test.js`. Have an expert check the result for one of your own devices |
| Table formulas | Calculated by the same code on screen, in PDF and in Excel export | `shared.test.js`. Verify the formulas you rely on |

## Decisions you need to make

- **Roles.** The starter roles are examples. Match them to your job descriptions and review them periodically.
- **Pages** are working records, not controlled documents. Decide what may stay on a page and what must become a document.

- **Procedures.** The system carries out procedures; you still write and approve them.
- **Risk acceptance.** The threshold is severity × probability ≥ 10 (`RISK_HIGH` in `server/reports.js`). Set it to your own policy.
- **Indicator targets** in `server/reports.js` are examples.
- **Regulatory requirement sets** (`modules/regulatory/sets.js`) are our own short wording, read in December 2026. India's rule text was read in its 2017 version, and later amendments mostly from secondary sources. A regulatory expert has to confirm the sets, and check them again when a rule changes. In vitro diagnostics and US premarket approval are not covered.
- **Reporting deadlines** are calculated for India, the EU and the US as the longest time allowed. Many rules say "immediately". Public holidays are not taken out of work days. For any other market the date is entered by hand.
- **AQL tables** follow the published structure of ISO 2859-1, level II, normal inspection only. Switching rules are not included. Check them against your copy.
- **Electronic signature law** (for example 21 CFR Part 11 or EU Annex 11) needs a gap assessment and your own procedures.
- **Retention.** Nothing is ever deleted. Keep backups for the retention period and test restoring them.

## Known limits

- One server process and one database file. No single sign-on, email or barcode scanner support.
- Someone with direct access to the database file could rebuild the whole audit chain. Restrict that access and store the latest chain hash from the integrity check elsewhere.
- Accounts covers invoices, bills, payments, credits and budgets. It is not a general ledger or tax system.
- Nonconforming part-quantities are handled on the whole lot: the full lot is held until the case is closed.
- Changing `modules/` or `server/modules/` changes validated software, so use change control.
