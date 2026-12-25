/**
 * Portfolio: live client websites designed and developed by Works Beyond.
 * Listed with the owner's go-ahead (supplied 2026-12-23; LTM Ventures and Tej EduTech added 2026-12-24).
 * Order is the owner's: most premium first.
 *
 * Keep entries factual: what the business does (from its own site) and what
 * we built. Never add results, numbers or quotes the client hasn't approved.
 */

export type Project = {
  slug: string;
  client: string;
  url: string;
  industry: string;
  location?: string;
  /** One line about the client's business. */
  about: string;
  /** Case study page title (the " | Works Beyond" suffix is added by the template). */
  seoTitle: string;
  /** What we delivered. Keep to what was actually built. */
  deliverables: string[];
  /** Short description for cards. */
  summary: string;
  shot: { src: string; small: string; alt: string };
  /** Service slugs this project demonstrates, drives "Selected work" on service pages. */
  services: string[];
  /**
   * Optional case-study detail. Each block renders only when filled in, so pages never show
   * placeholders. Add only what the client has confirmed, no invented metrics or quotes.
   */
  story?: {
    challenge?: string;
    objectives?: string[];
    solution?: string;
    approach?: string;
    technologies?: string[];
    /** Verified, client-approved outcomes only. */
    outcomes?: string[];
    mobileShot?: { src: string; alt: string };
  };
};

const shot = (slug: string, client: string) => ({
  src: `/media/clients/${slug}.webp`,
  small: `/media/clients/${slug}-720.webp`,
  alt: `Home page of the ${client.replace(/^The /, "")} website`,
});

export const projects: Project[] = [
  {
    slug: "rapid-reel",
    client: "RapidReel Creations",
    url: "https://www.rapidreelcreations.com/",
    industry: "Video production",
    about: "A professional video editing studio turning raw footage into event reels, cinematic wedding films and brand promotions for creators and businesses.",
    seoTitle: "RapidReel Creations: Brand, Website & Payments",
    deliverables: ["Logo & brand identity", "Website design", "Website development", "Payment gateway integration", "Deployment & hosting", "End to end project ownership"],
    services: ["branding", "websites"],
    summary: "An end to end digital launch for a video studio: brand, cinematic website and online payments.",
    shot: shot("rapid-reel", "RapidReel Creations"),
    story: {
      challenge: "RapidReel Creations needed to go from a talented editing team to a brand people could find, trust and pay online. They had no identity, no website and no way to take bookings or collect payments without manual follow up.",
      objectives: ["A memorable brand identity", "A website as fast and cinematic as their edits", "Online booking and payment collection", "One partner for everything"],
      solution: "We took the whole project end to end. We designed the logo and brand identity, then designed and developed a high energy website that shows off their showreel, services, portfolio and pricing. We integrated a payment gateway so clients can book a slot and pay online, then deployed and launched the site.",
      approach: "The design borrows from the studio's own craft: bold type, dark cinematic frames and motion that feels like an edit timeline. Every page leads to one action, booking a slot, so visitors move from watching the work to paying for it in a few taps.",
    },
  },
  {
    slug: "tiny-treats",
    client: "Tiny Treats",
    url: "https://tinytreats.in/",
    industry: "Food & bakery",
    location: "Hyderabad",
    about: "A Hyderabad home bakery making fresh cookies, laddus, seed crackers and breads in small batches, with no maida, no added sugar and no artificial colours.",
    seoTitle: "Tiny Treats: Bakery Brand, Website & Ordering",
    deliverables: ["Logo & brand identity", "Website design", "Website development", "Online ordering & order handling", "Deployment & hosting"],
    services: ["branding", "websites"],
    summary: "A warm brand and storefront for a clean, homemade treats bakery, with ordering built in.",
    shot: shot("tiny-treats", "Tiny Treats"),
    story: {
      challenge: "Tiny Treats makes honest, homemade food without junk, and needed a brand that says so at a glance. Orders were coming in through scattered messages, which made it hard to show the full menu and keep track of what customers wanted.",
      objectives: ["A brand that feels homemade and premium", "A menu customers can browse easily", "Simple order placing and handling", "A site that works beautifully on phones"],
      solution: "We designed the Tiny Treats logo and brand, then designed and developed a storefront website with the full menu, the story behind the kitchen, a gallery and a clear ordering flow. Customers can pick their treats and place orders straight from the site, and the orders reach the baker ready to prepare. We deployed and launched it end to end.",
      approach: "Soft colours, real food photography and friendly, plain words carry the promise of clean ingredients. The layout is built for phones first, because that is where most people decide what to order.",
    },
  },
  {
    slug: "shre-dhruti",
    client: "Shre Dhruti Agency",
    url: "https://shredhruti.com/",
    industry: "Brand activation & events",
    location: "Hyderabad",
    about: "A woman led brand activation agency providing promotional manpower, event staffing, retail sampling and BTL campaigns across India.",
    seoTitle: "Shre Dhruti Agency: Full Brand & Website",
    deliverables: ["Logo design", "Website design", "Website development", "Brand portfolio video", "Invoice design", "Business cards & stationery", "Deployment & hosting"],
    services: ["branding", "websites", "video-editing"],
    summary: "A complete brand system for an events agency: logo, website, portfolio video and business stationery.",
    shot: shot("shre-dhruti", "Shre Dhruti Agency"),
    story: {
      challenge: "Shre Dhruti Agency works with established brands, so every touchpoint had to look as professional as the campaigns they run on the ground: the website, the pitch, even the invoice a client receives.",
      objectives: ["A confident, people first brand", "A website that wins quote requests", "A video that presents their work to new brands", "Consistent business stationery"],
      solution: "We built the whole brand system. We designed the logo, then designed and developed the website with services, industries, past work and a quote request flow. We produced a brand portfolio video to present the agency to new clients, and designed their invoices, business cards and more, so every document carries the same identity. Then we deployed the site and launched it.",
      approach: "The brand is built around people, because people are what the agency delivers. Bold headlines, real event imagery and a clear path to Request a Quote turn visitors into enquiries.",
    },
  },
  {
    slug: "wealthy-step",
    client: "Wealthy Step",
    url: "https://wealthystep.com/",
    industry: "Financial services",
    location: "Hyderabad",
    about: "An AMFI registered mutual fund distributor in Hyderabad offering goal based investments, SIPs, insurance and NRI services.",
    seoTitle: "Wealthy Step: Website, Admin Panel & Marketing",
    deliverables: ["Website design", "Website development", "Client data collection forms", "Admin panel for client management", "Deployment & hosting", "Social media management", "Reels & video content", "Digital marketing"],
    services: ["websites", "software", "digital-marketing", "video-editing"],
    summary: "A trusted finance website with client forms and an admin panel, backed by ongoing social media and reels.",
    shot: shot("wealthy-step", "Wealthy Step"),
    story: {
      challenge: "Wealthy Step needed more than a brochure. Their team collects details from every client for mutual funds and insurance, and that information had to be gathered securely and managed in one place, while the brand stayed visible to new investors every week.",
      objectives: ["A trustworthy home for investments and insurance", "Online forms that collect client details", "One admin panel to manage every client", "Steady reach on social media"],
      solution: "We designed and developed the website with investments, insurance, NRI services, calculators and a knowledge centre. We built data collection forms for mutual funds, health insurance and life insurance, and a proper admin panel where the team manages every client in one place. We deployed it end to end, and we continue to run their social media, reels and marketing.",
      approach: "Finance runs on trust, so the design is calm, clear and compliant, with registration details and disclaimers always in view. The forms are short and guided, so clients finish them, and the admin panel is built around how the team actually works day to day.",
    },
  },
  {
    slug: "hm-wealth",
    client: "HM Wealth",
    url: "https://hmwealth.in/",
    industry: "Financial services",
    location: "Hyderabad",
    about: "An AMFI registered mutual fund distributor in Hyderabad helping families plan SIPs, mutual funds and insurance around their goals.",
    seoTitle: "HM Wealth: Logo, Website & Social Media",
    deliverables: ["Logo design", "Website design", "Website development", "Deployment & hosting", "Social media management", "Reels & video content", "Digital marketing"],
    services: ["branding", "websites", "digital-marketing", "video-editing"],
    summary: "A family first brand and investing website, kept visible with ongoing social media and reels.",
    shot: shot("hm-wealth", "HM Wealth"),
    story: {
      challenge: "HM Wealth helps families invest for real goals: a child's future, a home, retirement. They needed a brand and website that explain money in plain words, and a steady presence where families spend their time.",
      objectives: ["A warm, credible brand", "A website built around family goals", "Easy first steps such as starting a SIP", "Regular social media and reels"],
      solution: "We designed the HM Wealth logo, then designed and developed a website built around goals, with products, services, calculators and a clear path to start a SIP or book a call. We deployed it end to end, and we continue to manage their social media, reels and marketing.",
      approach: "Goal led sections speak to what families care about, not fund jargon. Trust signals such as registration details sit right at the top, and every page offers a simple next step.",
    },
  },
  {
    slug: "thecohr",
    client: "The Co HR",
    url: "https://thecohr.com/",
    industry: "HR technology",
    location: "Hyderabad",
    about: "A human capital partner offering HR ERP software, remote HR services and ERP training for growing companies.",
    seoTitle: "The Co HR: Logo & Website Design",
    deliverables: ["Logo design", "Website design", "Website development", "Deployment & hosting"],
    services: ["branding", "websites"],
    summary: "A clear, product led brand and website for an HR software and services company.",
    shot: shot("thecohr", "The Co HR"),
    story: {
      challenge: "The Co HR offers three things at once: HR ERP software, outsourced HR services and training. They needed a brand and website that make all three easy to understand and lead companies to book a demo.",
      objectives: ["A modern, people first identity", "Clear explanations of three offerings", "More demo and call bookings"],
      solution: "We designed the logo and identity, then designed and developed the website, with each service explained in its own space and Book a Demo and Book a Call always within reach. We deployed it and launched it end to end.",
      approach: "A clean, product style layout presents the HR journey from recruiting to growth in simple steps, so decision makers see the whole value quickly.",
    },
  },
  {
    slug: "ltm-ventures",
    client: "LTM Ventures India",
    url: "https://ltmventuresindia.com/",
    industry: "Financial services",
    about: "LTM Ventures India LLP is the parent company of WealthyStep, offering financial, investment and insurance solutions.",
    seoTitle: "LTM Ventures India: Corporate Website",
    deliverables: ["Website design", "Website development", "Deployment & hosting"],
    services: ["websites"],
    summary: "A confident corporate home for the holding company behind WealthyStep.",
    shot: shot("ltm-ventures", "LTM Ventures India"),
    story: {
      challenge: "As the parent company of WealthyStep, LTM Ventures India needed its own corporate presence that explains the group and points customers to the right brand.",
      objectives: ["A clear corporate identity online", "A strong link to the WealthyStep brand", "Vision and mission told simply"],
      solution: "We designed, developed and deployed a corporate website that presents the holding group, its vision and mission, and its flagship brand, with a direct path to WealthyStep.",
      approach: "The site shares the same family look as WealthyStep, so visitors instantly see the two belong together, while keeping a more corporate tone for partners and stakeholders.",
    },
  },
  {
    slug: "tej-edutech",
    client: "Tej EduTech Consultancy",
    url: "https://www.tejedutech.com/",
    industry: "Education consultancy",
    about: "An education consultancy offering career counselling, admission guidance and scholarship support for students across India.",
    seoTitle: "Tej EduTech: Logo & Website Design",
    deliverables: ["Logo design", "Website design", "Website development", "Deployment & hosting"],
    services: ["branding", "websites"],
    summary: "A bright, student friendly brand and website for a career counselling and admissions consultancy.",
    shot: shot("tej-edutech", "Tej EduTech Consultancy"),
    story: {
      challenge: "Students and parents choosing a career or college need someone they can trust. Tej EduTech needed a brand and website that feel encouraging to students and credible to parents.",
      objectives: ["A fresh, trustworthy brand", "Clear counselling and admission services", "Easy ways to get in touch"],
      solution: "We designed the logo and brand, then designed, developed and deployed the website end to end, with counselling, admission guidance and scholarship support explained clearly and a quick way to reach the team on WhatsApp.",
      approach: "Bright colours and simple language speak to students, while clear service details and contact options reassure parents.",
    },
  },
];

export const getProject = (slug: string) => projects.find((p) => p.slug === slug);
export const projectsFor = (service: string) => projects.filter((p) => p.services.includes(service));
