# Admin only: removing the client portal

Decided by the owner on 28 Dec 2026. Keep the website and every admin feature. Remove client accounts and every client page. Updates go to clients over WhatsApp. A client acts only through a secure one time link, sent by WhatsApp and email.

## What a client can still do, and how

| Before (inside the client portal) | After |
|---|---|
| Activate the portal from an invitation | Removed. The admin sends a **welcome message** (WhatsApp plus email) with the onboarding link |
| Fill in onboarding forms and upload files | **Onboarding link** |
| Read, accept, decline or ask about a quotation or proposal | **Quotation link** |
| Sign an agreement or AMC | **Signing link**, sealed PDF as today |
| Accept AMC terms | Part of the AMC signing link |
| View an invoice, pay online (Razorpay) or report a bank transfer | **Invoice link** with Pay and "I paid by bank transfer" |
| Approve a deliverable version or ask for changes | **Approval link** for that exact version |
| Approve or reject a change request | **Approval link** for that change |
| Open a support ticket or website update request | The admin records it from WhatsApp |
| Read projects, documents, meetings, retainers, notifications | Removed. Files go out by a **file link** or WhatsApp; meeting invitations stay as calendar emails |

## How links stay safe

* One link per document and purpose, 32 random bytes, only a hash is stored.
* Every action re-checks the link: not expired, not cancelled, still the same client and document.
* Rate limited per IP; never indexed (noindex, no-store, no referrer).
* Admin sees sent, opened, done, and can cancel or resend a link.
* Links that change something (accept, sign, approve) work once; viewing links can expire (default 30 days).
* No client sign in, no client sessions, no client passwords or codes.

## Admin login

The website keeps no visible admin link. **Ctrl+Shift+E**, or clicking the logo three times, opens `/admin/sign-in`. That only saves typing; the protection is the password plus authenticator code.

## Phase 2: how it works now

* Link kinds: file, quotation or proposal, agreement to sign, AMC terms, invoice, work to review, change to approve, onboarding form.
* The admin sends a link from the client's page ("Send by link"), or from the record itself ("Send to the client by link"). Anything but a file must go to a named contact; a signing link only to one of that request's signers.
* A link acts as its contact. Contacts need no account: signers, payers and approvers are recorded by contact, and the signing code goes to the contact's email.
* A link is marked done when its step is finished (accepted or declined, signed or declined, terms accepted, change decided, form sent in, invoice paid in full, files received). A done link still shows the result and its files, and cannot repeat the step.
* An invoice link stays open until the invoice is paid; a work link stays open across new versions until the files are received.
* Files open only if they belong to the link's own record.
* Still to do in Phase 4: the automatic emails that point to the old portal pages.

## Phases

1. **Links foundation**: `client_links` table (new migration), link service, public `/l/[token]` route, admin "Send link" with WhatsApp and email, tests.
2. **Move the client steps to links**: onboarding, quotation and proposal, signing and AMC, invoice and payment, deliverable and change approvals, file links.
3. **Welcome and admin flow**: welcome message on registering a client; "Record from WhatsApp" for support and update requests; link status on each client.
4. **Remove the client portal**: `/portal`, `/sign-in`, `/invite`, email code sign in, client sessions and client in-app notifications. Hidden admin login on the website.
5. **Check everything**: tests rewritten for links, security review, speed, then development; production only with approval.


## Phase 3: how it works now

- **Welcome.** After registering a client, the client page offers "Prepare welcome message": a thank you, what to expect on WhatsApp, and a link to the first onboarding form still to fill in (general first). The owner sends it from WhatsApp (the app opens WhatsApp with the message ready; it is never recorded as sent, only as opened), and it can also go by email. `clients.welcomed_at` records when it was last prepared.
- **Support from WhatsApp.** Support has "Record a request from WhatsApp" (choose the contact, type, subject, what they said) and each open request has "The client replied on WhatsApp". Messages are kept under the client's name with `via = WHATSAPP`, shown as "recorded from WhatsApp", and audited as the owner's action. The client is taken from the contact, never from the form.
- **Website updates from WhatsApp.** Client care, update requests has the same recorder. A recorded request goes through the normal review, classification and allowance steps. A reply from WhatsApp moves a request waiting for information back to review.
- **Fixed on the way:** the client form's business type, description, company WhatsApp, client since and contact WhatsApp were never saved. They are now, and Add contact has a WhatsApp field.

## Phase 4: how it works now

- **Gone:** `/portal`, `/sign-in` and `/invite` (all answer 404), the email code sign in (the Better Auth email OTP plugin), client sessions (`requireClient`), invitations, client in-app notifications, the "Client login" links in the website header and footer, and the portal shell. Only admins can create a session; the sign in gate refuses every other account.
- **Contacts have no accounts.** A new contact is active straight away. "Turn off" a contact and every link already sent to them stops working; turned off contacts get no emails and cannot be chosen for a link. "Turn on" brings them back for new links.
- **Automatic emails carry their own link.** Each email about one record issues a fresh personal link for each active contact (`issueEmailLink`, not counted as a manual link): quotations and proposals, replies on them, signature requests and reminders, the signed copy (a file link to the sealed PDF), invoices and reminders, credit notes with a balance left, payment rejections, shared documents (a file link to that PDF), work to review, changes to approve, AMC terms, onboarding requests, and care renewal messages (the `[secure link]` placeholder). Everything else (project updates, meetings, receipts, support replies, completion) points to WhatsApp instead. No email mentions a portal.
- **Links are never kept.** Once an email is sent, any `/l/` link in its stored copy is replaced with "(link removed after sending)".
- **Website updates waiting for review:** "The client replied on WhatsApp" now asks for their answer: approved (completes it and uses the reserved update, as their own approval did) or changes (back to work).
- **Care reports:** the email says the PDF follows by secure link; once the PDF is ready, send it from the client's page.
- **Hidden admin login:** Ctrl+Shift+E (Cmd+Shift+E on a Mac) anywhere on the website, or three quick clicks on the header logo, opens `/admin/sign-in`. Only where the admin panel is configured.
- **Kept on purpose:** the database tables for old client accounts and invitations (no destructive migration), and `/verify/[code]` for checking a signed record.
- **Not moved:** project feedback was given in the portal; there is no client form for it now (ask on WhatsApp).
