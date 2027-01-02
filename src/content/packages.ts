/**
 * Packages and prices, as approved by the owner on 2027-01-02.
 * Every card lists its features in full (no "everything in" shortcuts) and its own Complimentary list.
 * Prices are whole rupees. The business is not GST registered, so no tax line is shown.
 */

export type Feature = string | { text: string; note: string };

export type Package = {
  id: string;
  name: string;
  price: number;
  unit?: string; // "per reel", "per month"...
  pitch: string;
  bestSeller?: boolean;
  features: Feature[];
  complimentary: Feature[];
  /** Shown where a package has no complimentary extras: the next step up. */
  hint?: string;
};

export type PackageGroup = {
  id: "website" | "video" | "ads";
  label: string;
  title: string;
  intro: string;
  packages: Package[];
  terms: string[];
};

const FEES = "Government fees and email plan costs, if any, are paid by you.";

const websiteGifts: Feature[] = [
  "SSL security certificate (HTTPS)",
  "1 year free hosting, deployment and support",
  { text: "Help setting up your business email", note: FEES },
  { text: "Help with your trademark registration", note: FEES },
  "Launch video for your website, ready to post on your social media",
];

const baseSite = [
  "Mobile responsive design",
  "Contact page with enquiry form",
  "WhatsApp chat integration",
  "Social media integration",
  "Google Maps location",
];

const brandKit = [
  "Logo design (2 concepts)",
  "Business card design, print ready",
];

export const packageGroups: PackageGroup[] = [
  {
    id: "website",
    label: "Website",
    title: "Website packages",
    intro: "Design, development and deployment, all handled by us. You get a finished website, live and secure.",
    packages: [
      {
        id: "website-starter",
        hint: "Add your brand identity with Standard: logo, business card and Google Business Profile, for ₹7,999.",
        name: "Starter",
        price: 4999,
        pitch: "A clean, professional website for a new business.",
        features: ["Up to 5 pages", ...baseSite, "Fast loading setup", "Secure, spam protected forms"],
        complimentary: websiteGifts,
      },
      {
        id: "website-standard",
        hint: "Business, our best seller, adds up to 10 pages, letterhead, Google Analytics and free basic SEO.",
        name: "Standard",
        price: 7999,
        pitch: "Your website plus your brand identity.",
        features: [
          "5 to 8 pages",
          ...baseSite.slice(0, 2),
          "Email alerts for every enquiry",
          ...baseSite.slice(2),
          "Fast loading setup",
          "Secure, spam protected forms",
          ...brandKit,
          "Favicon and social media profile picture",
          "Brand colour and font guide",
          "Google Business Profile setup",
        ],
        complimentary: websiteGifts,
      },
      {
        id: "website-business",
        name: "Business",
        price: 9999,
        bestSeller: true,
        pitch: "A complete business website, planned around what your business needs.",
        features: [
          "Up to 10 pages, planned for your business",
          "Custom layout, not a fixed template",
          "Mobile responsive design",
          "Service or product showcase sections",
          "Contact page with enquiry form",
          "Email alerts for every enquiry",
          "WhatsApp chat integration",
          "Social media integration",
          "Google Maps location",
          "Page speed optimisation",
          "Secure, spam protected forms",
          ...brandKit,
          "Letterhead design",
          "Favicon and social media profile picture",
          "Brand colour and font guide",
          "Google Business Profile setup",
          "Google Analytics setup",
          "Google Search Console setup",
          "2 rounds of changes",
        ],
        complimentary: [...websiteGifts, "Basic SEO setup: page titles, descriptions, sitemap and Google indexing"],
      },
      {
        id: "website-premium",
        name: "Premium",
        price: 14999,
        pitch: "For businesses that need more pages and features.",
        features: [
          "Up to 20 pages, planned for your business",
          "Custom layout, not a fixed template",
          "Mobile responsive design",
          "Blog or news section you can update yourself",
          "Booking, enquiry or catalogue features, as your business needs",
          "Service or product showcase sections",
          "Contact page with enquiry form",
          "Email alerts for every enquiry",
          "WhatsApp chat integration",
          "Social media integration",
          "Google Maps location",
          "Page speed optimisation",
          "Secure, spam protected forms",
          ...brandKit,
          "Letterhead design",
          "Favicon and social media profile picture",
          "Brand colour and font guide",
          "Google Business Profile setup",
          "Google Analytics setup",
          "Google Search Console setup",
          "3 rounds of changes",
          "Priority support for 3 months",
        ],
        complimentary: [...websiteGifts, "Basic SEO setup: page titles, descriptions, sitemap and Google indexing"],
      },
    ],
    terms: [
      "We handle everything: design, development and deployment.",
      "You buy your own domain name. We connect it to your website for you.",
      "Hosting, deployment and support are free for the first year. From the 2nd year, hosting is around ₹2,000 a year per website.",
    ],
  },
  {
    id: "video",
    label: "Video editing",
    title: "Video editing packages",
    intro: "Send us your raw footage. We send back scroll stopping reels and videos in 24 to 48 hours.",
    packages: [
      {
        id: "video-single",
        hint: "Posting often? The Reel Pack gives you 10 reels a month for ₹4,999.",
        name: "Single Reel",
        price: 699,
        unit: "per reel",
        pitch: "One polished reel, whenever you need it.",
        features: ["1 reel up to 60 seconds", "Captions", "Music matched to your video", "Colour correction", "Smooth transitions", "Delivered in 24 to 48 hours"],
        complimentary: [],
      },
      {
        id: "video-pack",
        hint: "Go further with Growth: 21 reels a month, motion graphics and a free brand intro animation.",
        name: "Reel Pack",
        price: 4999,
        unit: "per month",
        pitch: "Regular reels to keep your page active.",
        features: ["10 reels a month", "Captions", "Music matched to each video", "Colour correction", "Smooth transitions", "Thumbnail covers", "Instagram and YouTube Shorts formats", "Delivered in 24 to 48 hours"],
        complimentary: [],
      },
      {
        id: "video-growth",
        name: "Growth",
        price: 9999,
        unit: "per month",
        bestSeller: true,
        pitch: "Post almost every day and grow faster.",
        features: [
          "21 reels a month",
          "Captions",
          "Music matched to each video",
          "Colour correction",
          "Smooth transitions",
          "Motion graphics",
          "Hook editing for the first 3 seconds",
          "Thumbnail covers",
          "Instagram and YouTube Shorts formats",
          "Priority editing",
          "Delivered in 24 to 48 hours",
        ],
        complimentary: ["A brand intro animation", "Guidance to plan your content calendar"],
      },
      {
        id: "video-youtube",
        hint: "Turn the same footage into reels too. The Reel Pack gives you 10 a month for ₹4,999.",
        name: "YouTube Long Video",
        price: 400,
        unit: "per minute",
        pitch: "Long form videos edited to keep viewers watching.",
        features: ["Full edit of your long form video", "Cuts, pacing and clean audio", "Captions", "Colour correction", "Background music", "Thumbnail design", "Chapters", "Delivered in 24 to 48 hours"],
        complimentary: [],
      },
      {
        id: "video-avatar",
        name: "AI Avatar Reel",
        price: 999,
        unit: "per reel",
        pitch: "Be on social media without showing your face. A realistic AI avatar of you, with your own cloned voice.",
        features: [
          "A realistic AI avatar that looks natural",
          "Your own voice, cloned from a short recording",
          "1 reel up to 60 seconds",
          "Script help for your topic",
          "Captions",
          "Music and sound design",
          "Smooth transitions and motion effects",
          "Instagram and YouTube Shorts formats",
          "Delivered in 24 to 48 hours",
        ],
        complimentary: ["Your avatar and voice are saved for every future reel", "Guidance to plan your content calendar"],
      },
    ],
    terms: [
      "You send the raw footage. We deliver each video in 24 to 48 hours.",
      "For AI Avatar Reels, you send clear photos or a short video of yourself and a voice recording. We create your avatar and voice only from your own recordings, with your written consent.",
    ],
  },
  {
    id: "ads",
    label: "Meta ads",
    title: "Meta ads packages",
    intro: "Facebook and Instagram ads, set up, run and reported by us, so your budget reaches the right people.",
    packages: [
      {
        id: "ads-starter",
        hint: "Need your images and videos edited into ads? Ads + Creatives does it, with a monthly strategy call.",
        name: "Ads Starter",
        price: 5999,
        unit: "per month",
        pitch: "You provide ready images and videos. We run the ads.",
        features: [
          "Meta Business Manager setup",
          "Ad account setup",
          "Meta Pixel setup on your website",
          "Audience targeting by location, age and interests",
          "Up to 2 campaigns",
          "Ad copy writing",
          "Campaign monitoring",
          "Budget optimisation",
          "Weekly performance report",
        ],
        complimentary: [],
      },
      {
        id: "ads-creatives",
        name: "Ads + Creatives",
        price: 9999,
        unit: "per month",
        bestSeller: true,
        pitch: "We edit your images and videos into ads, and run them.",
        features: [
          "Meta Business Manager setup",
          "Ad account setup",
          "Meta Pixel setup on your website",
          "Audience targeting by location, age and interests",
          "Up to 3 campaigns",
          "Ad copy writing",
          "Editing your images and videos into ad creatives",
          "Up to 6 ad creatives a month",
          "A/B testing of creatives",
          "Lead form or WhatsApp lead ads",
          "Campaign monitoring",
          "Budget optimisation",
          "Weekly performance report",
        ],
        complimentary: ["A monthly strategy call"],
      },
      {
        id: "ads-growth",
        name: "Ads Growth",
        price: 14999,
        unit: "per month",
        pitch: "More campaigns and creatives for faster growth.",
        features: [
          "Meta Business Manager setup",
          "Ad account setup",
          "Meta Pixel setup on your website",
          "Audience targeting by location, age and interests",
          "Up to 4 campaigns",
          "Ad copy writing",
          "Editing your images and videos into ad creatives",
          "Up to 12 ad creatives a month",
          "A/B testing of creatives",
          "Lead form or WhatsApp lead ads",
          "Retargeting campaigns",
          "Lookalike audiences",
          "Campaign monitoring",
          "Budget optimisation",
          "Weekly performance report",
        ],
        complimentary: ["A monthly strategy call"],
      },
    ],
    terms: [
      "Ad budget is separate. You pay it directly to Meta, and you choose your daily budget.",
      "You provide all images and videos. On Ads Starter they must be ready to use. If they need editing, choose Ads + Creatives.",
    ],
  },
];

export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
