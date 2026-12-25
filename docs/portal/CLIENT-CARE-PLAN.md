# Client care: digital assets, renewals, AMC and maintenance (integration plan)

Extension of the portal from the owner's "Client lifecycle, domain renewals, AMC and maintenance" brief
(25 Dec 2026). The goal is long term care: Works Beyond tracks each client's websites, domains and renewals,
tells clients early and honestly, and shows the real work done under the Annual Maintenance Contract (AMC).

**Status (25 Dec 2026):** built on `feature/client-portal` and covered by the end to end tests; not deployed.
Operating notes are in `docs/DEVELOPMENT.md` under "Client care notes".

## 1. What is reused (no second system)

| Need | Reused from |
|---|---|
| Client record, contacts, status, notes | `clients`, `client_contacts` (adds WhatsApp number, relationship start date, business type) |
| Invoices for AMC and renewals, tax, numbering | `invoices` + `invoice_items` (new invoice kind `RENEWAL`, several lines per invoice) |
| Manual payments, Razorpay test mode, receipts | the payments module; a paid invoice queues the follow up job, as projects do |
| Quotation for a major update | `offers` (QUOTATION) linked to the update request |
| AMC agreement PDF, care report PDF | `appendSystemDocumentVersion` + the PDF engine (new document type `CARE_REPORT`) |
| Emails, in app notifications | `queueEmail`, `notifyAdmins`, `notifyClient` (notifications gain dismissed and resolved states) |
| Scheduled and retried work | the `jobs` table and the tick (new job types, all idempotent by dedupe key) |
| Files on requests and maintenance evidence | `stored_files` with the existing upload checks (new purposes) |
| History and exports audit | `audit_logs` |

Retainers (Phase 7) stay for monthly retained work billed every period. An AMC is different: a yearly term starts
only when it is paid (and accepted), carries an update allowance, and renews by invoice.

## 2. New records

* **digital_assets**: websites, web and mobile apps, software, business email, social profiles, analytics, other.
  Each belongs to one client and optionally one project. Websites can be monitored.
* **domains**: one row per domain (several per client), linked to a website if any. Registrar, registered owner,
  dates, term, estimated and actual cost, who is responsible (client or Works Beyond), whether Works Beyond may
  renew, auto renew (unknown, on, off), management link, nameservers, DNS provider, status, last verified and
  how. No passwords or registrar keys, ever: forms refuse them and point to delegated access.
* **subscriptions**: hosting, SSL, business email, software and other recurring third party services, each with
  its own renewal date and price, so domain, hosting and AMC never share one expiry date.
* **care_plans**: AMC plan templates (name, fee, yearly allowance, inclusions, exclusions). The default plan uses
  the global default fee, ₹3,000 at first, changeable in Settings.
* **care_agreements** (WB-AMC-0001): one per client and covered assets, with **versions** that freeze fee,
  discount, allowance, inclusions and exclusions when offered, and **terms** (one AMC year each).
  Changing a plan or the default fee never changes an existing version, term or invoice.
* **care_terms**: start and end by calendar years (29 Feb rolls to 28 Feb), status pending payment, active, ended,
  cancelled, one invoice each. The database refuses two live terms of one agreement that overlap.
* **allowance_entries**: a ledger per term: grant, reserve, release, consume, adjust (adjust needs a reason).
  Remaining = granted − reserved − consumed ± adjustments, read under a row lock so two requests cannot both take
  the last one. Unused requests expire with the term.
* **update_requests** (WB-UR-0001): the client's website change requests, with status history, messages and
  files, classification (minor, major, covered by warranty or maintenance) and, for major ones, a quotation.
* **maintenance_activities**: genuine work only, entered by the owner (or written by a real completed request or a
  real check), with category, what was found, what was done, outcome, evidence, client visible or not. Append only.
* **health_checks**: real periodic checks of monitored websites (HTTP status, response time, TLS certificate
  expiry). Results: available, unavailable, check failed, unknown. Two failed rounds in a row before an alert.
* **renewals** and **renewal_reminders**: one row per renewal cycle of a domain, subscription or AMC term, with
  amount, responsibility, payment and communication state, verified completion and the new expiry date.
  Reminders are rows (renewal + offset), so a retried job can never send one twice.
* **communications**: email and WhatsApp contacts about a renewal, invoice or request. WhatsApp is recorded as
  "opened" when the owner starts it and "sent" only when the owner confirms.
* **care_reports**: monthly, quarterly, annual or renewal summaries built from the records above, reviewed by
  the owner, then published as a PDF in the client's portal.

## 3. Rules that keep it honest

* A paid domain or hosting invoice marks the renewal **paid**, never **renewed**. Renewed needs the owner to enter
  the provider's new expiry date (or accept a date found by an RDAP lookup) and optional evidence.
* No check is shown as done unless it ran. Reports list what was not checked as "not checked".
* Expiry dates are never invented. Missing dates show "date needed" and appear in "needs verification".
* Monitoring only fetches the client's own registered websites: public http(s) on ports 80 and 443, DNS resolved
  and refused for private, loopback, link local and metadata addresses, redirects re-checked, short timeouts,
  small bodies, at most a few checks a day per site.
* Nothing is bought or renewed externally by the system. It reminds, prepares invoices and asks the owner.
* Exports are Excel only (ExcelJS, MIT licensed), admin only, audited, with formula injection neutralised.
  The Phase 8 CSV activity export and JSON client export become Excel workbooks.

## 4. Build order

1. Schema and migrations with database rules (checks, overlap exclusion, append only, no delete).
2. Admin: assets, domains, subscriptions on the client page; AMC plans in Settings; agreements and terms.
3. Renewals dashboard with filters; reminder engine (30, 15, 7, 3, 1, 0 days by default, configurable).
4. Email templates with preview and edit; WhatsApp links with preview, copy and confirmation.
5. Renewal invoices (combined lines), activation of a paid AMC term, verification of external renewals.
6. Client portal: "Website care" (coverage, allowance, renewals, activity, reports), update requests.
7. Health checks; care report PDFs; Excel exports; AMC analytics (expected, invoiced, collected kept apart).
8. End to end tests of the 43 step workflow, security tests, build, docs.
