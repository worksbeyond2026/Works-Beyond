/**
 * Service catalogue. Each entry drives the services index, the home
 * services reel, its own detail page, sitemap entry and Service schema.
 *
 * `object` names the render in /public/media/objects/<name>/ (stills); its turntable frame
 * sequence (`frames`) is archived, unserved, in /design-assets/objects/<name>/frames/
 * (rendered in house for the Works Beyond launch film).
 */

export type Service = {
  slug: string;
  name: string;
  /** Short label for nav, chips and the form. */
  short: string;
  /** One sentence, plain language: what the client gets. */
  promise: string;
  seo: { title: string; description: string };
  /** Other names people search for this service (Service alternateName in schema). */
  aka: string[];
  intro: string[];
  /** What changes for the business, outcomes, not statistics. */
  outcomes: { title: string; body: string }[];
  capabilities: string[];
  deliverables: string[];
  approach: { title: string; body: string }[];
  faqs: { q: string; a: string }[];
  object: { name: string; frames: number; alt: string };
  related: string[];
};

export const services: Service[] = [
  {
    slug: "branding",
    name: "Brand identity",
    short: "Branding",
    promise: "A name people remember and a look they recognise before they read a word.",
    seo: {
      title: "Branding Agency & Logo Designers in Hyderabad",
      description:
        "Premium logo design, brand identity and guidelines that make your business look established from day one. Hyderabad studio, fixed proposal before work starts.",
    },
    aka: ["branding agency", "logo designers", "logo design company", "brand identity designers"],
    intro: [
      "A brand is the promise a business makes before it says anything. We turn yours into a system: a mark, a palette, a type voice and the rules that keep them consistent everywhere they appear.",
      "Every identity we design is built to work as hard on a 16 pixel favicon as on a shop sign, a reel or a pitch deck.",
    ],
    outcomes: [
      { title: "Recognised, not just seen", body: "A distinctive mark and colour system that people connect to you after one encounter." },
      { title: "Consistent everywhere", body: "Guidelines and ready to use files so every designer, printer and platform gets it right." },
      { title: "Priced with confidence", body: "A considered identity lets a business charge for the quality it already delivers." },
    ],
    capabilities: ["Brand strategy & positioning", "Logo & symbol design", "Colour & typography systems", "Brand guidelines", "Stationery & packaging", "Social media kits"],
    deliverables: ["Logo suite in SVG, PNG, WebP, PDF & EPS", "Favicon and app icon set", "Brand guide", "Social avatars & templates"],
    approach: [
      { title: "Listen", body: "We study the business, the audience and the competition before a single sketch." },
      { title: "Explore", body: "Several genuinely different directions, each with a reason behind it." },
      { title: "Refine", body: "One direction, tested at every size and on every surface it will live on." },
      { title: "Hand over", body: "A complete kit and a guide, so the brand stays intact long after launch." },
    ],
    faqs: [
      { q: "How do I choose the best branding agency in Hyderabad?", a: "Look at real identities they have shipped, not just mockups, and ask how they arrived at each one. A good agency starts with your business and customers, shows several genuinely different directions, and hands over every file you own. We work that way and agree scope and price in writing first." },
      { q: "How long does a brand identity take?", a: "Most identities take three to six weeks, depending on how many directions and applications are involved. We agree the timeline before we start." },
      { q: "Do I own the final logo?", a: "Yes. Once the project is complete and paid for, the final artwork and files are yours." },
    ],
    object: { name: "logo", frames: 22, alt: "A pencil drawing the letter B on a sketchbook beside brand colour swatches" },
    related: ["ui-ux-design", "websites", "digital-marketing"],
  },
  {
    slug: "ui-ux-design",
    name: "UI / UX design",
    short: "UI/UX",
    promise: "Interfaces that feel obvious to use, because every screen was designed around a real person.",
    seo: {
      title: "UI/UX Designers in Hyderabad for Apps & Websites",
      description:
        "User research, wireframes, prototypes and premium interface design for websites, mobile apps and software. Designs that are easy to use and convert better.",
    },
    aka: ["UI UX designers", "UI UX design agency", "product designers", "app designers"],
    intro: [
      "Good design is invisible: people find what they came for and finish what they started. We map the journeys, prototype the flows and design the screens that make that happen.",
      "Design and development live in the same studio here, so what we design is what gets built.",
    ],
    outcomes: [
      { title: "Fewer drop offs", body: "Clear journeys remove the friction that quietly loses customers." },
      { title: "Faster decisions", body: "Clickable prototypes let you test ideas before paying to build them." },
      { title: "A system, not screens", body: "Reusable components keep the product consistent as it grows." },
    ],
    capabilities: ["User journeys & information architecture", "Wireframes", "Interactive prototypes", "Visual interface design", "Design systems", "Usability reviews"],
    deliverables: ["Journey maps", "Clickable prototype", "Production ready design files", "Component library"],
    approach: [
      { title: "Understand", body: "Who uses it, what they need, and where they get stuck today." },
      { title: "Structure", body: "Flows and wireframes that settle the logic before the look." },
      { title: "Design", body: "A visual language that fits the brand and works for every screen size." },
      { title: "Validate", body: "Prototype reviews and handover alongside our developers." },
    ],
    faqs: [
      { q: "What should I look for in a UI/UX designer?", a: "Ask to see the thinking behind a design, not only the final screens: who the users were, what was tested and what changed. Good UI/UX design makes the next step obvious on every screen, which is what turns visitors into customers." },
      { q: "Can you redesign an existing app or website?", a: "Yes. We start with a review of what works and what doesn't, then redesign in stages so the business keeps running." },
    ],
    object: { name: "site", frames: 33, alt: "A laptop and phone showing the same responsive website design" },
    related: ["websites", "mobile-apps", "software"],
  },
  {
    slug: "websites",
    name: "Websites",
    short: "Websites",
    promise: "Fast, beautiful websites that turn visitors into enquiries.",
    seo: {
      title: "Website Designers & Developers in Hyderabad",
      description:
        "Premium, fast, mobile first websites designed and developed in house, built to rank on Google and turn visitors into enquiries. See 8 live client sites.",
    },
    aka: ["website designers", "website developers", "web design company", "web development company", "website design agency"],
    intro: [
      "Your website is the one salesperson who works every hour of every day. We design and build it to be fast, findable and clear about what you do and why someone should choose you.",
      "From a focused landing page to a full multipage site with a CMS, every build is mobile first and tuned for search from day one.",
    ],
    outcomes: [
      { title: "Found on search", body: "Technical SEO, clean structure and fast loading built in, not bolted on." },
      { title: "More enquiries", body: "Clear calls to action, WhatsApp and forms placed where people are ready to act." },
      { title: "Yours to update", body: "Content you can edit without calling a developer for every change." },
    ],
    capabilities: ["Business & corporate websites", "Landing pages", "Ecommerce", "CMS integration", "Technical SEO", "Performance optimisation"],
    deliverables: ["Responsive website", "SEO setup & sitemap", "Analytics", "Hosting & launch support"],
    approach: [
      { title: "Plan", body: "Goals, pages, content and the actions we want visitors to take." },
      { title: "Design", body: "Layouts designed for your brand and your customers, not a template." },
      { title: "Build", body: "Modern, fast code tested on real phones, tablets and desktops." },
      { title: "Launch", body: "Domain, hosting, search console and a handover walkthrough." },
    ],
    faqs: [
      { q: "How do I find the best website designers in Hyderabad?", a: "Open their live client websites on your phone and check how fast and clear they are. Ask who writes the code, whether the site is built for Google from the start, and who owns it after launch. Every site in our portfolio is live and clickable, built in house, and handed over to the client." },
      { q: "Do you build on WordPress or custom code?", a: "Both. We recommend the right platform for your needs: a CMS when you edit often, a custom build when performance and experience matter most." },
      { q: "Will my website work on mobile?", a: "Every site is designed mobile first and tested on real devices before launch." },
    ],
    object: { name: "web", frames: 24, alt: "A laptop displaying a cafe website with an orange hero image" },
    related: ["ui-ux-design", "digital-marketing", "branding"],
  },
  {
    slug: "mobile-apps",
    name: "Mobile apps",
    short: "Mobile apps",
    promise: "Android and iOS apps that people keep on their home screen.",
    seo: {
      title: "Mobile App Developers in Hyderabad: Android & iOS",
      description:
        "Android and iOS app design and development from first prototype to Play Store and App Store launch. One Hyderabad team for design, build and support.",
    },
    aka: ["mobile app developers", "app development company", "android app developers", "iOS app developers"],
    intro: [
      "An app earns its place on someone's phone by being useful every time it opens. We design and build cross platform apps that are quick, reliable and simple to use.",
      "We handle the whole journey: product scope, design, development, store submission and updates after launch.",
    ],
    outcomes: [
      { title: "One codebase, two stores", body: "Cross platform builds reach Android and iOS without doubling the cost." },
      { title: "Built to be used", body: "Onboarding, notifications and flows designed around daily habits." },
      { title: "Ready to grow", body: "A clean architecture that welcomes new features instead of fighting them." },
    ],
    capabilities: ["Product scoping", "Cross platform development", "Native integrations", "Backend & APIs", "Store submission", "Maintenance"],
    deliverables: ["Android & iOS apps", "Admin dashboard (if needed)", "Store listings", "Documentation"],
    approach: [
      { title: "Scope", body: "Define the smallest version that delivers real value." },
      { title: "Design", body: "Prototype the core flows and test them early." },
      { title: "Build", body: "Short cycles with working builds you can try on your own phone." },
      { title: "Ship", body: "Store submission, monitoring and a plan for the next release." },
    ],
    faqs: [
      { q: "How do I choose a mobile app development company?", a: "Ask whether the same team designs and builds the app, how they test on real devices, and what support looks like after launch. A good partner will also tell you honestly if a website or web app would serve your customers better." },
      { q: "Do I need both an app and a website?", a: "Not always. We'll tell you honestly whether an app, a website or a web app suits your customers best." },
    ],
    object: { name: "app", frames: 1, alt: "Two smartphones showing a cafe ordering app" },
    related: ["ui-ux-design", "software", "ai-automation"],
  },
  {
    slug: "software",
    name: "Custom software",
    short: "Software",
    promise: "Software shaped around how your business actually works.",
    seo: {
      title: "Custom Software Development Company in Hyderabad",
      description:
        "Custom web applications, dashboards, CRMs and internal tools shaped around how your business works. Clear scope and a fixed proposal before we build.",
    },
    aka: ["software developers", "custom software company", "web application developers", "CRM developers"],
    intro: [
      "Off the shelf tools make you change the way you work. Custom software does the opposite. We build web applications, dashboards and internal tools that fit your process and remove the spreadsheets holding it together.",
    ],
    outcomes: [
      { title: "Hours back every week", body: "Repetitive tasks handled by the system, not your team." },
      { title: "One source of truth", body: "Customers, orders and reports in one place instead of five." },
      { title: "Secure by default", body: "Role based access, backups and clean, maintainable code." },
    ],
    capabilities: ["Web applications", "Dashboards & reporting", "CRM & ERP tools", "Booking & billing systems", "API integrations", "Cloud deployment"],
    deliverables: ["Production application", "Admin & user roles", "Technical documentation", "Support plan"],
    approach: [
      { title: "Map", body: "We learn your process step by step before designing the system." },
      { title: "Prototype", body: "Key screens and data flows reviewed with the people who'll use them." },
      { title: "Build", body: "Incremental releases so value arrives early and often." },
      { title: "Support", body: "Monitoring, fixes and improvements as the business grows." },
    ],
    faqs: [
      { q: "Is custom software better than an off the shelf tool?", a: "When your process is standard, an existing tool is usually cheaper. Custom software pays off when you are working around a tool every day, or when the way you work is your advantage. We will tell you which case you are in before quoting." },
      { q: "Can you connect the software to tools we already use?", a: "Usually, yes: payment gateways, WhatsApp, Google Workspace, accounting tools and most services with an API." },
    ],
    object: { name: "soft", frames: 1, alt: "A laptop showing application source code" },
    related: ["ai-automation", "mobile-apps", "ui-ux-design"],
  },
  {
    slug: "ai-automation",
    name: "AI automation",
    short: "AI automation",
    promise: "AI assistants and automations that answer, book and follow up while you focus on the work.",
    seo: {
      title: "AI Automation & WhatsApp Chatbot Company in Hyderabad",
      description:
        "AI chatbots, WhatsApp automation and lead follow up that reply to customers instantly, day and night. Built for small and growing businesses in India.",
    },
    aka: ["AI automation agency", "chatbot developers", "WhatsApp chatbot company", "AI agents for business"],
    intro: [
      "Most businesses lose leads in the gap between a message arriving and someone replying. We close that gap with AI assistants and automations that respond instantly, qualify enquiries and hand the right ones to your team.",
      "Everything we automate is designed with a human in control. The AI does the repetitive part, you make the decisions.",
    ],
    outcomes: [
      { title: "Instant replies", body: "Customers get answers and bookings at any hour." },
      { title: "No lead forgotten", body: "Automatic follow ups and reminders, logged where your team can see them." },
      { title: "Less busywork", body: "Data entry, reports and routine messages handled automatically." },
    ],
    capabilities: ["AI chat assistants", "WhatsApp automation", "Lead capture & follow up", "Workflow automation", "Document & data processing", "AI integration into existing tools"],
    deliverables: ["Configured assistant or workflow", "Admin controls", "Usage reporting", "Team training"],
    approach: [
      { title: "Find the leak", body: "We identify where time and leads are being lost today." },
      { title: "Design the flow", body: "What the AI handles, what it escalates and how it sounds." },
      { title: "Build & test", body: "Tested against real questions before customers ever see it." },
      { title: "Improve", body: "We review conversations and keep tuning the results." },
    ],
    faqs: [
      { q: "What can an AI chatbot do for a small business?", a: "It can answer common questions on WhatsApp or your website instantly, collect enquiry details, book appointments and pass warm leads to your team with the full conversation. It works best on the repetitive questions you already answer every day." },
      { q: "Will an AI assistant replace my staff?", a: "No. It handles repetitive questions and bookings so your team can spend time on customers who need a person." },
    ],
    object: { name: "ai", frames: 27, alt: "A friendly white robot with orange eyes waving" },
    related: ["software", "digital-marketing", "websites"],
  },
  {
    slug: "video-editing",
    name: "Video & motion",
    short: "Video & motion",
    promise: "Reels, films and motion graphics that stop the scroll and say something worth staying for.",
    seo: {
      title: "Video Editing, Reels & Motion Graphics in Hyderabad",
      description:
        "Scroll stopping Instagram reels, brand films, motion graphics and 3D product visuals in any language, edited by a Hyderabad studio.",
    },
    aka: ["video editors", "reels editing service", "motion graphics studio", "video production"],
    intro: [
      "Attention is decided in the first second. We script, design, animate and edit videos that earn it, from short reels to brand films with 3D visuals, word timed captions and a proper sound mix.",
      "We produce in any language your audience speaks, so your message lands with the people you actually serve.",
    ],
    outcomes: [
      { title: "Stops the scroll", body: "Hooks, pacing and visuals designed for how people actually watch." },
      { title: "Explains in seconds", body: "Motion graphics that make a complex offer simple." },
      { title: "On brand, every time", body: "Consistent typography, colour and sound across every video." },
    ],
    capabilities: ["Reels & short form video", "Brand & launch films", "Motion graphics", "3D product visuals", "Captions & subtitles", "Sound design & music mix"],
    deliverables: ["Edited videos in every needed format", "Thumbnails & covers", "Caption files", "Project source on request"],
    approach: [
      { title: "Script", body: "A hook, a message and a call to action, before anything is filmed." },
      { title: "Design", body: "Scene plans, visual style and on screen typography." },
      { title: "Produce", body: "Editing, animation, 3D, captions and sound." },
      { title: "Deliver", body: "Exported for every platform, ready to post." },
    ],
    faqs: [
      { q: "How do I choose a video editor for my business reels?", a: "Watch their recent reels with the sound off: the first two seconds and the captions should still hold you. Ask whether they understand your business, not only editing software, and whether they work in the language your customers speak." },
      { q: "Do you create videos in Telugu, Hindi or other languages?", a: "Yes. We create videos in English, Telugu, Hindi and other languages, or a natural mix, with captions to match." },
    ],
    object: { name: "video", frames: 27, alt: "A video editing timeline on a monitor with a film clapperboard" },
    related: ["digital-marketing", "branding", "ai-automation"],
  },
  {
    slug: "digital-marketing",
    name: "Digital marketing",
    short: "Marketing",
    promise: "Marketing that brings the right people to your door and shows you exactly what worked.",
    seo: {
      title: "Digital Marketing Agency in Hyderabad: Social & Ads",
      description:
        "Social media, performance ads, local SEO and content that bring the right customers to you, with clear monthly reporting on what worked.",
    },
    aka: ["digital marketing agency", "social media marketing agency", "local SEO", "performance marketing"],
    intro: [
      "Good marketing isn't louder, it's clearer. We plan what to say, who to say it to and where, then create the content, run the campaigns and report what they returned.",
      "Social media, ads and search work as one system here, alongside the brand and videos made in the same studio.",
    ],
    outcomes: [
      { title: "The right audience", body: "Targeting built around your real customers and locations." },
      { title: "Content with a plan", body: "A calendar of posts, reels and campaigns that build on each other." },
      { title: "Clear reporting", body: "Plain language reports on what you spent and what it brought back." },
    ],
    capabilities: ["Social media management", "Meta & Google ads", "Local SEO & Google Business Profile", "Content strategy", "Influencer & creator content", "Analytics & reporting"],
    deliverables: ["Marketing plan", "Monthly content calendar", "Ad campaigns", "Monthly reports"],
    approach: [
      { title: "Audit", body: "Where you stand today on social, search and ads." },
      { title: "Plan", body: "Goals, audiences, channels and a content calendar." },
      { title: "Run", body: "Content, campaigns and community management." },
      { title: "Report", body: "What worked, what didn't, and what we'll change next." },
    ],
    faqs: [
      { q: "How do I choose a digital marketing agency in Hyderabad?", a: "Be careful with anyone who guarantees rankings or followers. Ask what they will measure, how often they report, and what happens in the first ninety days. Good marketing builds on a strong website and brand, so it helps when one team handles all three." },
      { q: "Do you guarantee results?", a: "No honest agency can guarantee rankings or sales. We guarantee a clear plan, consistent execution and transparent reporting." },
    ],
    object: { name: "mkt", frames: 25, alt: "A megaphone beside a phone showing a social media post with likes" },
    related: ["video-editing", "websites", "branding"],
  },
];

export const getService = (slug: string) => services.find((s) => s.slug === slug);
