# Listings setup guide: Bing, Google Business Profile, Clutch

One guide for the three listings that matter most right now. Every field you need is written out, ready to copy and paste.

Do them in this order:

| # | Listing | Time | What it does |
|---|---|---|---|
| 1 | Bing Webmaster Tools | 5 minutes | Puts the site in Bing, Yahoo, DuckDuckGo, ChatGPT search and Microsoft Copilot |
| 2 | Google Business Profile | 30 minutes, then verification | Puts Works Beyond on Google Maps and in "near me" searches |
| 3 | Clutch | 45 minutes, then reviews | Puts Works Beyond in the "top agencies in Hyderabad" lists that rank first on Google |

> **Golden rule:** use exactly the same name, phone, website and description everywhere. Google and AI search engines trust a business more when its details match on every site.

---

## Your business details (copy from here every time)

**Business name**
```text
Works Beyond
```

**Website**
```text
https://www.worksbeyond.com
```

**Phone and WhatsApp**
```text
+91 90146 21810
```

**Email**
```text
hello@worksbeyond.com
```

**City**
```text
Hyderabad, Telangana, India
```

**Tagline**
```text
From Idea to Impact
```

**One line description** (for short "about" boxes)
```text
Works Beyond is a Hyderabad based creative and technology agency offering web development, custom software, branding, video editing, AI automation and digital marketing services worldwide.
```

**Social profiles**
```text
https://www.instagram.com/worksbeyond.official
```
```text
https://www.linkedin.com/company/worksbeyond/
```

**Logo files** (in this project)
- Square logo for profile pictures: `public/android-chrome-512x512.png` (512 × 512)
- Brand share image for covers: open https://www.worksbeyond.com/opengraph-image in a browser and save it (1200 × 630)

**Things only you know.** Fill these in before you start, and use the same answers everywhere:

| Detail | Your answer |
|---|---|
| Opening hours (for example Monday to Saturday, 10:00 to 19:00) | ________ |
| Year Works Beyond was founded | ________ |
| Team size (Clutch asks for a range, for example 2 to 9) | ________ |
| Typical hourly rate in USD (Clutch asks, for example under $25 or $25 to $49) | ________ |
| Smallest project you accept, in USD (Clutch asks, for example $1,000+) | ________ |
| Founder or contact person name (Clutch asks) | ________ |

Only write real answers. If you're unsure of one, leave it blank rather than guessing.

---

## 1. Bing Webmaster Tools (5 minutes)

You already set up Google Search Console, so Bing can copy everything from it.

1. Open **https://www.bing.com/webmasters** and click **Sign in**. Use the same Google account you used for Search Console (choose "Sign in with Google").
2. On the "Add your site" screen you'll see two boxes. Choose the left one, **Import your sites from GSC**, and click **Import**.
3. Click **Continue**, then allow Bing to read your Search Console data.
4. Tick **worksbeyond.com** and click **Import**.
5. That's it. Bing verifies the site automatically and copies your sitemap.

**Check after 2 or 3 days:**
1. In Bing Webmaster Tools, open **Sitemaps** in the left menu. `https://www.worksbeyond.com/sitemap.xml` should show **Success** with 28 URLs.
2. Open **URL Inspection**, paste `https://www.worksbeyond.com/` and click **Request indexing**.

**Bonus: Bing Places (Bing Maps).** Once your Google Business Profile is verified (step 2 below), open **https://www.bingplaces.com**, choose **Import from Google Business Profile**, and sign in with the same Google account. Your Bing Maps listing is created from it in a few clicks.

---

## 2. Google Business Profile (30 minutes, then verification)

This is the most important of the three for local searches like "website designers near me" and "branding agency Hyderabad".

### Before you start
- Use the **business Google account** (the one that owns Search Console and Analytics), not a personal one.
- Have your phone ready. Google usually verifies with a short video of your workplace, or a code.
- **Never use a fake or virtual office address.** Google suspends profiles for it. You'll enter your real address for verification and then **hide it**, so the public never sees it.

### Step by step
1. Open **https://business.google.com** and click **Manage now**.
2. **Business name:** paste:
```text
Works Beyond
```
   Don't add extra words like "Best Web Design Agency". Google treats that as spam and can suspend the profile.
3. **Business category:** type and choose:
```text
Website designer
```
4. **Do you want to add a location customers can visit?** Choose **No**. This makes it a service-area business with no public address.
5. **Where do you serve your customers?** Add these one by one:
```text
Hyderabad
```
```text
Secunderabad
```
```text
Telangana
```
```text
Andhra Pradesh
```
6. **Contact details:**
   - Phone: `+91 90146 21810`
   - Website: paste this exact link. The tag at the end lets enquiries from Google show "google / organic" as their lead source:
```text
https://www.worksbeyond.com/?utm_source=google&utm_medium=organic&utm_campaign=gbp
```
7. **Mailing address (for verification only):** enter your real address. It stays hidden because you chose "No" in step 4.
8. **Verification:** choose whichever method Google offers (video, phone, SMS or email) and follow its instructions. It can take a few minutes to a few days.

### After verification: complete the profile
Open your profile (search "Works Beyond" on Google while signed in, or go to business.google.com) and click **Edit profile**.

**Additional categories.** Add only services you actually sell:
```text
Graphic designer
```
```text
Software company
```
```text
Marketing agency
```
```text
Video editing service
```
```text
Internet marketing service
```

**Description** (Google allows up to 750 characters; this is 679):
```text
Works Beyond is a Hyderabad based creative and technology agency. We design and build websites, brands, mobile apps and custom software, and we create reels, motion graphics and digital marketing that bring in enquiries. We also set up AI automation such as WhatsApp chatbots that reply to customers instantly. One team handles your project from the first idea to launch, so your brand, website, videos and marketing all work together. We work in English and Telugu with businesses across Hyderabad, Telangana, Andhra Pradesh, India and worldwide. Every project starts with a written scope and a fixed proposal, and you own all the files and code at the end. From Idea to Impact.
```

**Opening hours:** your real hours from the table above.

**Services.** Under **Edit services**, add each of these with its description:

| Service | Description |
|---|---|
| Website design and development | Fast, mobile first websites designed and developed in house, built to rank on Google and turn visitors into enquiries. |
| Branding and logo design | Logo design, visual identity and brand guidelines that make your business look established from day one. |
| UI/UX design | User research, wireframes, prototypes and interface design for websites, apps and software. |
| Mobile app development | Android and iOS apps from first prototype to Play Store and App Store launch. |
| Custom software development | Web applications, dashboards, CRMs and internal tools shaped around how your business works. |
| AI automation and WhatsApp chatbots | AI chatbots, WhatsApp automation and lead follow up that reply to customers instantly, day and night. |
| Video editing and reels | Instagram reels, brand films, motion graphics and 3D product visuals in English and Telugu. |
| Digital marketing | Social media, performance ads, local SEO and content, with clear monthly reporting. |

**Photos.** Upload:
- **Logo:** `public/android-chrome-512x512.png`
- **Cover:** the brand image from https://www.worksbeyond.com/opengraph-image
- **Work:** screenshots of the 8 live client websites, found in this project at `public/media/clients/` (rapid-reel, tiny-treats, shre-dhruti, wealthy-step, hm-wealth, thecohr, ltm-ventures, tej-edutech). Add a caption with the client name to each.

Don't upload stock photos of people presented as your team.

**Social links.** Under **Edit profile**, then **Social profiles**, add Instagram and LinkedIn (links above).

### Reviews (this decides how high you appear on Maps)
1. On your profile, click **Ask for reviews** and copy the review link.
2. Send it personally to each of your 8 clients on WhatsApp. Message to copy (fill in the name and link):
```text
Hi [Name], thank you again for working with us on your website. If you are happy with it, would you mind leaving a short Google review for Works Beyond? It really helps a small studio like ours. Here is the link: [review link]. Thank you!
```
3. Reply to every review, briefly and personally.

**Never** pay for reviews, offer discounts for them, or ask friends to post fake ones. Google removes them and can suspend the profile.

### Every month
- Post one **update** on the profile (a new project, a reel, a tip) with a photo and a link to the matching page on your site.
- Answer any questions in the **Q&A** section.

---

## 3. Clutch (45 minutes, then reviews)

Clutch's lists ("Top Web Developers in Hyderabad", "Top Branding Agencies in Hyderabad", "Top Chatbot Companies in Hyderabad") appear at the top of Google for those searches. A free profile puts Works Beyond in them. Where you rank inside the lists depends mainly on **verified client reviews**.

### Create the profile
1. Open **https://clutch.co/get-listed** and click **Get Listed** (the free option). **Don't** choose a paid sponsorship; it isn't needed.
2. Create an account with the business email **hello@worksbeyond.com**. You'll get a verification email there.
3. Fill in the company details:

| Field | What to enter |
|---|---|
| Company name | `Works Beyond` |
| Website | `https://www.worksbeyond.com` |
| Tagline | `From Idea to Impact` |
| Founded | your real year (table above) |
| Employees | your real range (table above) |
| Hourly rate | your real range (table above) |
| Minimum project size | your real amount (table above) |
| Location | Hyderabad, Telangana, India |
| Phone | `+91 90146 21810` |
| Admin contact | your name (table above) |

**Company summary** (copy):
```text
Works Beyond is a creative and technology agency in Hyderabad, India. We bring brand, design, engineering, video, marketing and AI automation under one roof, so a single team takes your project from the first idea to launch.

What we do:
Website design and development: fast, mobile first websites built to rank on Google and turn visitors into enquiries.
Branding: logo design, visual identity and brand guidelines.
UI/UX design for websites, apps and software.
Mobile app development for Android and iOS.
Custom software: web applications, dashboards, CRMs and internal tools.
AI automation: WhatsApp chatbots, lead follow up and workflow automation.
Video: Instagram reels, brand films and motion graphics in English and Telugu.
Digital marketing: social media, performance ads and local SEO.

How we work: every project starts with a written scope, a timeline and a fixed proposal. You get working designs at every milestone and own all files and code at launch. We work in English and Telugu with clients across India and worldwide.

See our live client websites at https://www.worksbeyond.com/work
```

### Service lines (your focus)
Clutch asks what percentage of your work each service is. Use your real split. A starting point to adjust (the total must be 100%):

| Service line on Clutch | Your % |
|---|---|
| Web Development | ____ |
| Web Design | ____ |
| Branding | ____ |
| Mobile App Development | ____ |
| Custom Software Development | ____ |
| Video Production | ____ |
| Social Media Marketing | ____ |
| AI Development (chatbots) | ____ |

For each service line Clutch may also ask about client focus (small business, mid-market) and industries. Choose: **Financial services, Education, Food & Beverage, Events, Human Resources, Media**. These match your real portfolio.

### Portfolio (add all 8)
Under **Portfolio**, click **Add portfolio item** for each project. Title, link and screenshot for each:

| Title | Link | Screenshot in this project |
|---|---|---|
| RapidReel Creations website | https://www.rapidreelcreations.com/ | `public/media/clients/rapid-reel.webp` |
| Tiny Treats website | https://tinytreats.in/ | `public/media/clients/tiny-treats.webp` |
| Shre Dhruti Agency website | https://shredhruti.com/ | `public/media/clients/shre-dhruti.webp` |
| Wealthy Step website | https://wealthystep.com/ | `public/media/clients/wealthy-step.webp` |
| HM Wealth website | https://hmwealth.in/ | `public/media/clients/hm-wealth.webp` |
| The Co HR website | https://thecohr.com/ | `public/media/clients/thecohr.webp` |
| LTM Ventures India website | https://ltmventuresindia.com/ | `public/media/clients/ltm-ventures.webp` |
| Tej EduTech Consultancy website | https://www.tejedutech.com/ | `public/media/clients/tej-edutech.webp` |

For each description, copy the client's line from the case study page on your site (https://www.worksbeyond.com/work/...). Clutch may not accept `.webp` files. If it refuses one, open the image in a browser, take a screenshot and upload that instead.

### Reviews (the most important part)
Clutch ranks agencies mainly by **verified reviews**: Clutch's own team phones or emails your client and writes up an interview.
1. In your Clutch dashboard, open **Reviews**, then **Get reviews**, and copy your review invitation link.
2. Ask 2 or 3 of your happiest clients. Message to copy:
```text
Hi [Name], we are building our profile on Clutch, a site where businesses find agencies. Would you be open to a short review of your website project with us? It takes about 10 minutes online or by phone, and Clutch does the interview, not us. Here is the link: [Clutch link]. Thank you, it would mean a lot!
```
3. Reviews usually appear within 1 to 3 weeks after the client completes them.

**Never** write reviews yourself or ask anyone who wasn't a real client. Clutch verifies every reviewer and removes fake reviews.

### After the profile is live
Once the profile is approved, send me the link. I'll add it to the website's structured data (`sameAs`), so Google and AI search engines connect the profile to Works Beyond.

---

## Checklist

- [ ] Filled in the "things only you know" table
- [ ] **Bing:** imported from Google Search Console
- [ ] **Bing:** sitemap shows Success (check after 2 to 3 days)
- [ ] **Google Business Profile:** created as a service-area business, address hidden
- [ ] **Google Business Profile:** verified
- [ ] **Google Business Profile:** description, categories, services, hours, photos, social links added
- [ ] **Google Business Profile:** review link sent to all 8 clients
- [ ] **Bing Places:** imported from Google Business Profile
- [ ] **Clutch:** profile created with summary and service lines
- [ ] **Clutch:** all 8 portfolio items added
- [ ] **Clutch:** review requests sent to 2 or 3 clients
- [ ] **Clutch profile link** sent to Claude to add to the website

Stuck on any step? Send a screenshot of the screen you're on.
