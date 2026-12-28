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

## Phases

1. **Links foundation**: `client_links` table (new migration), link service, public `/l/[token]` route, admin "Send link" with WhatsApp and email, tests.
2. **Move the client steps to links**: onboarding, quotation and proposal, signing and AMC, invoice and payment, deliverable and change approvals, file links.
3. **Welcome and admin flow**: welcome message on registering a client; "Record from WhatsApp" for support and update requests; link status on each client.
4. **Remove the client portal**: `/portal`, `/sign-in`, `/invite`, email code sign in, client sessions and client in-app notifications. Hidden admin login on the website.
5. **Check everything**: tests rewritten for links, security review, speed, then development; production only with approval.
