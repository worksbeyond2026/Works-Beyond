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
    about: "A professional video editing service turning raw footage into reels and social content for creators and businesses.",
    deliverables: ["Website design", "Website development"],
    services: ["websites"],
    summary: "A high energy, cinematic website for a video editing studio.",
    shot: shot("rapid-reel", "RapidReel Creations"),
  },
  {
    slug: "tiny-treats",
    client: "Tiny Treats",
    url: "https://tinytreats.in/",
    industry: "Food & bakery",
    location: "Hyderabad",
    about: "A Hyderabad home bakery making fresh cookies, dry fruit laddus, millet breads and no maida treats in small batches.",
    deliverables: ["Website design", "Website development"],
    services: ["websites"],
    summary: "A warm, appetising storefront for a homemade treats brand.",
    shot: shot("tiny-treats", "Tiny Treats"),
  },
  {
    slug: "shre-dhruti",
    client: "Shre Dhruti Agency",
    url: "https://shredhruti.com/",
    industry: "Brand activation & events",
    location: "Hyderabad",
    about: "A brand activation agency providing promotional manpower, event staffing, retail sampling and BTL campaigns across India.",
    deliverables: ["Website design", "Website development"],
    services: ["websites"],
    summary: "A bold, people first website for a brand activation and events agency.",
    shot: shot("shre-dhruti", "Shre Dhruti Agency"),
  },
  {
    slug: "wealthy-step",
    client: "Wealthy Step",
    url: "https://wealthystep.com/",
    industry: "Financial services",
    location: "Hyderabad",
    about: "An AMFI registered mutual fund distributor in Hyderabad offering goal based investments, SIPs, insurance and NRI services.",
    deliverables: ["Website design", "Website development"],
    services: ["websites"],
    summary: "A trustworthy home for mutual funds, insurance and financial planning.",
    shot: shot("wealthy-step", "Wealthy Step"),
  },
  {
    slug: "hm-wealth",
    client: "HM Wealth",
    url: "https://hmwealth.in/",
    industry: "Financial services",
    location: "Hyderabad",
    about: "An AMFI registered mutual fund distributor in Hyderabad helping families plan SIPs, mutual funds and insurance.",
    deliverables: ["Website design", "Website development"],
    services: ["websites"],
    summary: "A friendly, family first portal for investing and insurance.",
    shot: shot("hm-wealth", "HM Wealth"),
  },
  {
    slug: "thecohr",
    client: "The Co HR",
    url: "https://thecohr.com/",
    industry: "HR technology",
    about: "A human capital platform offering HR ERP software, remote HR services and ERP training for growing companies.",
    deliverables: ["Website design", "Website development"],
    services: ["websites"],
    summary: "A clear, product led website for an HR software and services company.",
    shot: shot("thecohr", "The Co HR"),
  },
  {
    slug: "ltm-ventures",
    client: "LTM Ventures India",
    url: "https://ltmventuresindia.com/",
    industry: "Financial services",
    about: "LTM Ventures India LLP is the parent company of WealthyStep, offering financial, investment and insurance solutions.",
    deliverables: ["Website design", "Website development"],
    services: ["websites"],
    summary: "A confident corporate home for the holding company behind WealthyStep.",
    shot: shot("ltm-ventures", "LTM Ventures India"),
  },
  {
    slug: "tej-edutech",
    client: "Tej EduTech Consultancy",
    url: "https://www.tejedutech.com/",
    industry: "Education consultancy",
    about: "An education consultancy offering career counselling, admission guidance and scholarship support for students across India.",
    deliverables: ["Website design", "Website development"],
    services: ["websites"],
    summary: "A bright, student friendly website for a career counselling and admissions consultancy.",
    shot: shot("tej-edutech", "Tej EduTech Consultancy"),
  },
];

export const getProject = (slug: string) => projects.find((p) => p.slug === slug);
export const projectsFor = (service: string) => projects.filter((p) => p.services.includes(service));
