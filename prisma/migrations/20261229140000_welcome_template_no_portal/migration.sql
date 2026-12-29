-- The client welcome template described the client portal, which no longer exists. Add a new version that
-- describes how clients work with us now (WhatsApp and secure links). Only when the template was never
-- edited: an owner's own later version is left alone. Documents already made keep their own text.
INSERT INTO document_template_versions (id, template_id, version, body, change_note)
SELECT 'tplv_client_welcome_2', 'tpl_client_welcome', 2, $tpl$# Welcome to Works Beyond

Dear {{client.name}},

Thank you for choosing Works Beyond for {{client.company}}. We are glad to be working with you.

## Your details

| Item | Detail |
| --- | --- |
| Client reference | {{client.reference}} |
| Services | {{services}} |
| Date | {{document.date}} |

## How we work together

- **WhatsApp** for updates, questions and quick decisions.
- **Secure links** by WhatsApp or email when something needs you: a form, a quotation, an agreement to sign or an invoice. Each link is only for you and works for a few days.
- **Copies by email** of your verified details and signed agreements, for your records.

## Contact

Write to {{company.email}} or call {{company.phone}}. You can also reply to any email from us.

We look forward to building something great together.

{{company.name}}$tpl$, 'Describes WhatsApp and secure links instead of the client portal'
WHERE EXISTS (SELECT 1 FROM document_templates WHERE id = 'tpl_client_welcome')
  AND NOT EXISTS (SELECT 1 FROM document_template_versions WHERE template_id = 'tpl_client_welcome' AND version >= 2);
