/**
 * Insights (blog). Articles are plain structured data so they render as
 * server HTML with Article schema. To add one, append an object below.
 */

export type Block =
  | { type: "p"; text: string }
  | { type: "h2"; text: string }
  | { type: "list"; items: string[] }
  | { type: "quote"; text: string };

export type Article = {
  slug: string;
  title: string;
  /** Shorter page title for search results, when the headline is long. */
  seoTitle?: string;
  description: string;
  date: string; // ISO
  readMinutes: number;
  topic: string;
  service: string; // related service slug
  body: Block[];
};

export const articles: Article[] = [
  {
    slug: "why-three-website-quotes-differ",
    title: "Why three website quotes for the same job can be so different",
    seoTitle: "Why Website Quotes Differ So Much",
    description:
      "One quote is ₹15,000, another ₹60,000, a third ₹2 lakh. Here is what usually sits behind each number, and the questions that tell you which one you need.",
    date: "2026-12-23",
    readMinutes: 5,
    topic: "Websites",
    service: "websites",
    body: [
      { type: "p", text: "Ask three people to build your website and you'll often get three very different prices. That isn't always someone overcharging. More often, each quote describes a different product hiding behind the same word: \"website\"." },
      { type: "h2", text: "The template quote" },
      { type: "p", text: "The lowest quote is usually a ready made theme with your logo, photos and text dropped in. It can go live quickly and suit a business that just needs to exist online. The tradeoff is that you look like many other businesses using the same theme, and the speed, structure and search setup are whatever the theme provides." },
      { type: "h2", text: "The customised quote" },
      { type: "p", text: "The middle quote typically starts from a framework but designs the pages around your business: your services, your customers' questions and the action you want them to take. Expect more planning, better copy placement and some search groundwork." },
      { type: "h2", text: "The custom built quote" },
      { type: "p", text: "The highest quote is usually designed from scratch and built in code for your goals: a distinctive look, careful performance work, structured data for search, integrations with your tools and room to grow. It costs more because more is being made." },
      { type: "h2", text: "Questions that make quotes comparable" },
      { type: "list", items: [
        "How many pages, and who writes the content?",
        "Is the design made for us, or adapted from a template?",
        "Will it be tested on real phones, and how fast will it load?",
        "What search setup is included: titles, sitemap, Google Business Profile?",
        "Who owns the domain, hosting and code after launch?",
        "What does support cost after the first month?",
      ] },
      { type: "p", text: "Put the same questions to every agency and the three numbers start to make sense. Then choose the quote that matches where your business is going, not only where it is today." },
    ],
  },
  {
    slug: "is-your-business-on-google",
    title: "Is your business really on Google? A ten minute check",
    description: "Most local customers search before they call. Here is a quick, free way to see what they find when they look for you.",
    date: "2026-12-22",
    readMinutes: 4,
    topic: "Digital marketing",
    service: "digital-marketing",
    body: [
      { type: "p", text: "Before most people visit a shop, book a clinic or call a contractor, they search. If your business doesn't show up, or shows old hours and a wrong number, that customer simply calls the next name on the list." },
      { type: "h2", text: "1. Search like a customer" },
      { type: "p", text: "Open a private browser window and search for what you sell plus your area, for example \"bakery in Kondapur\". Don't search your own name: customers who don't know you yet won't either. Note whether you appear, and who appears above you." },
      { type: "h2", text: "2. Check your Google Business Profile" },
      { type: "list", items: [
        "Is the profile claimed and verified?",
        "Are the address, map pin, phone number and hours correct?",
        "Do you have recent, real photos of your place and work?",
        "Are reviews being answered, the good ones and the difficult ones?",
      ] },
      { type: "h2", text: "3. Open your website on a phone" },
      { type: "p", text: "Most local searches happen on mobile. Does your site load quickly? Can someone call or message you in one tap? Is it obvious within a few seconds what you do and where you are?" },
      { type: "h2", text: "4. Make your details match everywhere" },
      { type: "p", text: "Your name, address and phone number should read exactly the same on your website, Google profile, social pages and directories. Small inconsistencies make it harder for search engines to trust the listing." },
      { type: "quote", text: "Being findable isn't a marketing trick. It's making sure the people already looking for you can actually reach you." },
    ],
  },
  {
    slug: "one-studio-or-five-vendors",
    title: "One studio or five vendors? What changes when your brand lives in one place",
    seoTitle: "One Studio or Five Vendors? What Changes",
    description: "A logo from one person, a website from another, videos from a third. Why that gets expensive, and when it's still the right call.",
    date: "2026-12-20",
    readMinutes: 4,
    topic: "Strategy",
    service: "branding",
    body: [
      { type: "p", text: "Many businesses build their presence piece by piece: a logo from a freelancer, a website from an agency, reels from an editor, ads from someone else again. Each piece can be good. Together, they often don't look or sound like the same business." },
      { type: "h2", text: "The hidden cost of handovers" },
      { type: "p", text: "Every new vendor needs the brief explained again, files sent again and feedback repeated. Colours drift, fonts change, the tone of voice wanders. You become the project manager of your own brand." },
      { type: "h2", text: "What one team changes" },
      { type: "list", items: [
        "One brief, shared by the designers, developers, editors and marketers.",
        "A single visual system applied to every website page, reel and ad.",
        "Faster decisions, because the people making each piece talk daily.",
        "One point of contact who is accountable for the whole result.",
      ] },
      { type: "h2", text: "When separate specialists still make sense" },
      { type: "p", text: "If you already have a strong brand system and an in house team, hiring a specialist for one gap can be the right call. The key is that someone owns consistency, whether that's you, your team or a studio." },
    ],
  },
];

export const getArticle = (slug: string) => articles.find((a) => a.slug === slug);
