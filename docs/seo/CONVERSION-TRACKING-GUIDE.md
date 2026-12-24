# Conversion tracking guide

## Principles
- GA4 loads **only after** the visitor allows analytics in the cookie banner, and only when `NEXT_PUBLIC_GA_ID` is set.
- **No personal data goes to analytics**: no names, emails, phone numbers, messages or company names. Events carry only categories such as service slugs, contact preference and source channel.
- Lead source attribution is kept in the browser's sessionStorage for the visit, travels with the enquiry to the team email, and is never sent to analytics.

## Events

| Event | When | Parameters | Mark as key event? |
|---|---|---|---|
| `generate_lead` | Enquiry accepted by the server | `services`, `contact_pref`, `budget_given`, `source` | **Yes** (the main conversion) |
| `form_submit` | Visitor presses submit (before the server answers) | `form`, `services` | No (compare with `generate_lead` to spot form failures) |
| `whatsapp_click` | Any WhatsApp link | `method`, `page` | Yes |
| `phone_click` | Any `tel:` link | `method`, `page` | Yes |
| `email_click` | Any `mailto:` link | `method`, `page` | Optional |
| `service_enquiry` | "Start a project" from a service page (`/contact?service=...`) | `cta`, `page`, `service` | No |
| `cta_click` | Any other link to `/contact` | `cta`, `page` | No |
| `page_view` | Client-side navigation | `page_path`, `page_location`, `page_title` | n/a |

Code: `src/components/layout/Analytics.tsx` (clicks), `src/components/contact/EnquiryForm.tsx` (form), `src/lib/analytics.ts` (consent-gated `track`), `src/lib/attribution.ts` (source).

## Lead source in the team email
Every enquiry email has a **Lead source** line, for example:
- `google / organic · campaign: gbp · landed on /` (from a UTM-tagged Google Business Profile link)
- `referral from linkedin.com · landed on /work/tiny-treats`
- `direct · landed on /services/websites`

It records the first page and source of the visit: UTM tags if present, otherwise the referring domain.

## UTM conventions
Use lower case and these values:

| Where | utm_source | utm_medium | utm_campaign |
|---|---|---|---|
| Google Business Profile website link | google | organic | gbp |
| Instagram bio | instagram | social | bio |
| LinkedIn posts | linkedin | social | (post topic) |
| WhatsApp broadcasts | whatsapp | message | (month) |
| Email signature | email | signature | team |

## Testing
1. Set `NEXT_PUBLIC_GA_ID` on a preview deployment, accept analytics in the banner, then use GA4 DebugView.
2. Click a WhatsApp link: `whatsapp_click` appears. Send a test enquiry: `form_submit` then `generate_lead`.
3. Check the team email shows the Lead source line.
4. Decline analytics in the banner and repeat: no events are sent.
