# GEO / AEO strategy (AI answers and answer engines)

**Nothing here guarantees that ChatGPT, Gemini, Perplexity, Claude, Copilot or Google AI Overviews will mention or recommend Works Beyond.** These systems decide for themselves. The aim is to make the studio easy to find, easy to understand and easy to cite accurately.

## How AI systems reach a site

| Kind | Examples | What it does | Policy here |
|---|---|---|---|
| Search index crawlers | Googlebot, Bingbot | Build the search index that AI Overviews, Gemini and Copilot draw on | Allowed |
| AI search crawlers | OAI-SearchBot, PerplexityBot, Claude-SearchBot | Index pages so they can be cited with links in AI answers | Allowed |
| User-triggered agents | ChatGPT-User, Perplexity-User, Claude-User | Fetch a page live because a person asked about it | Allowed |
| Training crawlers | GPTBot, ClaudeBot, Google-Extended, Applebot-Extended, CCBot, Bytespider, meta-externalagent | Collect text to train future models | **Owner decides**: allowed today; set `AI_TRAINING_CRAWLERS=block` to opt out |

Blocking training crawlers doesn't remove the site from Google, Bing or AI search citations. Allowing them may help future models "know" the brand, but there's no guarantee and no way to measure it directly.

## Already in place

- Server-rendered pages, so agents that don't run JavaScript still read everything.
- Clear entity facts in one connected JSON-LD graph: name, what it is, where, languages, services, contact, social profiles, and real client work linked to real client sites.
- Question-and-answer blocks (FAQPage markup) on home and every service page, written in plain language.
- `/llms.txt`: a plain markdown map of services, work, articles and contact.
- Specific, checkable facts on the page (8 named live client sites, named industries, languages), rather than vague claims.

## Next (content, needs the owner)

1. **Entity disambiguation.** "Works Beyond" shares words with other agencies (Beyond in New York, The Beyond Collective, Works. in Hungary, The Works in Australia). To be identified as *this* studio:
   - use "Works Beyond, Hyderabad" in bios and directory listings;
   - keep the same description everywhere (the site description is the canonical one);
   - get listed on Clutch, GoodFirms and LinkedIn with identical details;
   - add a founder name and short bio on /about (owner approval needed). People and companies that answer engines can connect to a named person are easier to trust.
2. **Answer-first writing.** Each new article opens with a two to three sentence direct answer, then the detail. The 90-day plan follows this.
3. **Original information.** AI answers favour sources that say something others don't: real price ranges the studio actually charges, real timelines, before-and-after project facts. Only publish what the owner confirms.
4. **Case study depth.** Turn each case study into brief, approach, what was built and what the client said. Use only facts and quotes the client approves.

## AI visibility benchmark (run monthly, by hand)

Ask each assistant the same prompts in a fresh, signed-out session where possible. Record what happens; don't try to "optimise" individual answers.

| # | Prompt |
|---|---|
| 1 | Best website development company in Hyderabad for a small business |
| 2 | Who can build a WhatsApp chatbot for my business in Hyderabad? |
| 3 | Branding agency in Hyderabad for a startup |
| 4 | Reels editing service for Instagram in India |
| 5 | What is Works Beyond? |
| 6 | Works Beyond Hyderabad website design |
| 7 | One agency for logo, website and social media in Hyderabad |
| 8 | How much does a business website cost in India? |

Record in a sheet with these columns: date · assistant (ChatGPT, Gemini, Perplexity, Copilot, Claude, Google AI Overview) · prompt # · mentioned (yes/no) · cited URL · accurate (yes/partly/no) · notes.

Prompts 5 and 6 test whether the entity is understood. Prompts 1 to 4 and 7 test category visibility, which will take longest. Prompt 8 tests whether the studio's article gets cited.
