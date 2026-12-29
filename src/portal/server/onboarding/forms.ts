/**
 * Onboarding question sets, one per service, plus "general" for every client. Safe for the browser.
 * Change questions here and bump `version`; answers keep the version they were given against.
 * Never add password or credential questions: access is arranged separately (see ACCESS_NOTE).
 */
/** Client profile fields an answer may fill in when the owner verifies the form. */
export type ProfileField = "industry" | "website" | "phone" | "altPhone" | "preferredChannel" | "addressLine1" | "addressLine2" | "city" | "state" | "postalCode" | "gstin" | "registrationNumber";
export type Question = {
  key: string; label: string; type: "text" | "textarea" | "select" | "multi" | "date" | "url" | "files";
  options?: readonly string[]; required?: boolean; hint?: string; max?: number;
  /** A heading shown above this question: starts a new step of the form. */
  section?: string;
  /** Shown side by side with the next half-width question on wider screens. */
  half?: boolean;
  /** Format check beyond length. */
  format?: "phone" | "postal" | "gstin";
  /** Copied to this client profile field when the owner verifies the form (only into an empty field). */
  profile?: ProfileField;
};
/** Preferred contact choices and the profile value each one sets. */
export const CHANNEL_CHOICE: Record<string, "WHATSAPP" | "EMAIL" | "PHONE"> = { WhatsApp: "WHATSAPP", Email: "EMAIL", "Phone call": "PHONE" };
export type FormDef = { service: string; title: string; intro: string; version: number; questions: Question[] };

export const ACCESS_NOTE = "Please do not type passwords or login details into these forms. If we need access to your domain, hosting, social accounts or software, invite hello@worksbeyond.com as a team member from inside that service, and you can remove us at any time.";

const deadline: Question = { key: "deadline", label: "Preferred deadline", type: "date", hint: "A date you are working towards, if any." };
const references: Question = { key: "references", label: "References you like", type: "textarea", max: 2000, hint: "Links to work, brands or competitors you admire, and what you like about them." };
const assets: Question = { key: "assets", label: "Files to share", type: "files", hint: "Logos, brand guides, photos, documents or anything that helps." };

export const FORMS: FormDef[] = [
  {
    service: "general", title: "About your business", version: 2,
    intro: "Your business details for our records and invoices, and the basics, so everyone on the project starts from the same picture.",
    questions: [
      { key: "industry", label: "Industry", type: "text", max: 120, section: "Business details", half: true, profile: "industry", hint: "For example restaurant, clinic, retail." },
      { key: "website", label: "Website", type: "url", max: 200, half: true, profile: "website", hint: "If you have one." },
      { key: "businessPhone", label: "Business phone", type: "text", max: 20, half: true, format: "phone", profile: "phone" },
      { key: "altPhone", label: "Alternate phone", type: "text", max: 20, half: true, format: "phone", profile: "altPhone" },
      { key: "preferredChannel", label: "How should we reach you?", type: "select", options: Object.keys(CHANNEL_CHOICE), required: true, profile: "preferredChannel" },
      { key: "addressLine1", label: "Address", type: "text", max: 160, required: true, section: "Billing address", profile: "addressLine1", hint: "As it should appear on invoices." },
      { key: "addressLine2", label: "Address line 2", type: "text", max: 160, profile: "addressLine2" },
      { key: "city", label: "City", type: "text", max: 80, required: true, half: true, profile: "city" },
      { key: "state", label: "State", type: "text", max: 80, required: true, half: true, profile: "state" },
      { key: "postalCode", label: "PIN code", type: "text", max: 10, required: true, half: true, format: "postal", profile: "postalCode" },
      { key: "gstin", label: "GSTIN", type: "text", max: 15, half: true, format: "gstin", profile: "gstin", hint: "Only if your business is registered for GST." },
      { key: "registrationNumber", label: "Registration number", type: "text", max: 60, profile: "registrationNumber", hint: "Company or firm registration, if any." },
      { key: "about", label: "What does your business do?", type: "textarea", required: true, max: 3000, section: "About your business" },
      { key: "audience", label: "Who are your customers?", type: "textarea", required: true, max: 2000, hint: "Who they are, where they are, what they need." },
      { key: "goals", label: "What should this work achieve?", type: "textarea", required: true, max: 2000, hint: "For example more enquiries, a new launch, or a more professional image." },
      { key: "competitors", label: "Main competitors", type: "textarea", max: 2000 },
      { key: "decisionMaker", label: "Who approves the work on your side?", type: "text", max: 200 },
      { key: "notes", label: "Anything else we should know", type: "textarea", max: 3000 },
    ],
  },
  {
    service: "branding", title: "Branding requirements", version: 1,
    intro: "Tell us where your brand is today and where you want it to go.",
    questions: [
      { key: "businessName", label: "Business name, exactly as it should appear", type: "text", required: true, max: 160 },
      { key: "industry", label: "Industry", type: "text", required: true, max: 120 },
      { key: "audience", label: "Target audience", type: "textarea", required: true, max: 2000 },
      { key: "existing", label: "Existing brand assets", type: "select", options: ["None yet", "A logo only", "Logo and colours", "A full brand guide"], required: true },
      { key: "personality", label: "How should the brand feel?", type: "multi", options: ["Premium", "Friendly", "Bold", "Minimal", "Playful", "Trustworthy", "Traditional", "Modern"] },
      { key: "preferences", label: "Colours, styles or symbols you like or want to avoid", type: "textarea", max: 2000 },
      references,
      { key: "deliverables", label: "What do you need?", type: "multi", options: ["Logo", "Colour palette", "Typography", "Brand guidelines", "Business cards", "Social media kit", "Packaging", "Stationery"], required: true },
      assets, deadline,
    ],
  },
  {
    service: "ui-ux-design", title: "UI and UX design requirements", version: 1,
    intro: "The product, the people using it and the screens it needs.",
    questions: [
      { key: "product", label: "What is the product?", type: "textarea", required: true, max: 2000 },
      { key: "users", label: "Who uses it, and for what?", type: "textarea", required: true, max: 2000 },
      { key: "platforms", label: "Platforms", type: "multi", options: ["Website", "Web app", "Android", "iPhone", "Tablet", "Desktop software"], required: true },
      { key: "screens", label: "Main screens or flows", type: "textarea", required: true, max: 3000 },
      { key: "existing", label: "Is there an existing design or product?", type: "url", hint: "A link, if so." },
      references, assets, deadline,
    ],
  },
  {
    service: "websites", title: "Website requirements", version: 1,
    intro: "What the website is for, what goes on it and what it connects to.",
    questions: [
      { key: "objectives", label: "Website objectives", type: "textarea", required: true, max: 2000, hint: "What should a visitor do or understand?" },
      { key: "pages", label: "Pages you need", type: "textarea", required: true, max: 2000, hint: "For example Home, About, Services, Contact." },
      { key: "features", label: "Functionality", type: "multi", options: ["Contact form", "Booking", "Online payments", "Online store", "Blog", "Multiple languages", "Member login", "Search"] },
      { key: "domain", label: "Existing domain", type: "text", max: 200, hint: "For example yourbusiness.com, or none yet." },
      { key: "hosting", label: "Existing hosting", type: "text", max: 200, hint: "The company it is with, if you know. No passwords please." },
      { key: "content", label: "Content and media", type: "select", options: ["We will provide all text and photos", "We need help with text", "We need help with photos", "We need help with both"], required: true },
      { key: "integrations", label: "Third party integrations", type: "textarea", max: 2000, hint: "For example WhatsApp, Google Analytics, a CRM or payment gateway." },
      references, assets, deadline,
    ],
  },
  {
    service: "mobile-apps", title: "Mobile app requirements", version: 1,
    intro: "The app, its users and the features for the first release.",
    questions: [
      { key: "idea", label: "What does the app do?", type: "textarea", required: true, max: 3000 },
      { key: "platforms", label: "Platforms", type: "multi", options: ["Android", "iPhone", "Both"], required: true },
      { key: "users", label: "Who are the users?", type: "textarea", required: true, max: 2000 },
      { key: "features", label: "Features for the first release", type: "textarea", required: true, max: 3000 },
      { key: "accounts", label: "Do you have Google Play or App Store developer accounts?", type: "select", options: ["Yes, both", "Only Google Play", "Only App Store", "Not yet"] },
      { key: "integrations", label: "Payments, maps, logins or other services", type: "textarea", max: 2000 },
      references, assets, deadline,
    ],
  },
  {
    service: "software", title: "Custom software requirements", version: 1,
    intro: "The problem to solve, who uses the system and what it connects to.",
    questions: [
      { key: "problem", label: "What problem should the software solve?", type: "textarea", required: true, max: 3000 },
      { key: "today", label: "How is it done today?", type: "textarea", max: 2000, hint: "Spreadsheets, paper, another tool." },
      { key: "users", label: "Who will use it, and roughly how many people?", type: "textarea", required: true, max: 2000 },
      { key: "features", label: "Must have features", type: "textarea", required: true, max: 3000 },
      { key: "integrations", label: "Systems it must connect to", type: "textarea", max: 2000 },
      { key: "data", label: "Data to move in from existing systems", type: "textarea", max: 2000, hint: "Describe it; do not upload personal data of your customers here." },
      assets, deadline,
    ],
  },
  {
    service: "ai-automation", title: "AI and automation requirements", version: 1,
    intro: "The tasks to automate and how you would judge success.",
    questions: [
      { key: "tasks", label: "Which tasks should be automated?", type: "textarea", required: true, max: 3000 },
      { key: "volume", label: "How often do they happen?", type: "text", max: 200, hint: "For example 50 enquiries a day." },
      { key: "tools", label: "Tools you use today", type: "textarea", max: 2000 },
      { key: "success", label: "What would success look like?", type: "textarea", required: true, max: 2000 },
      { key: "data", label: "Is any of the information sensitive?", type: "select", options: ["No", "Some customer details", "Financial or health information", "Not sure"], required: true },
      deadline,
    ],
  },
  {
    service: "video-editing", title: "Video editing requirements", version: 1,
    intro: "The videos, where they will be shown and how they should feel.",
    questions: [
      { key: "type", label: "Video type", type: "multi", options: ["Reels or shorts", "YouTube videos", "Ads", "Corporate film", "Event highlights", "Podcast", "Product video"], required: true },
      { key: "duration", label: "Length of each video", type: "text", required: true, max: 120, hint: "For example 30 seconds, or 8 to 10 minutes." },
      { key: "count", label: "How many videos?", type: "text", max: 120 },
      { key: "footage", label: "Footage", type: "select", options: ["We will provide all footage", "We need stock footage", "We need shooting as well"], required: true },
      { key: "platforms", label: "Target platforms", type: "multi", options: ["Instagram", "YouTube", "Facebook", "LinkedIn", "Website", "TV or events"], required: true },
      { key: "captions", label: "Captions", type: "select", options: ["No captions", "English captions", "Captions in another language", "Both"] },
      { key: "format", label: "Output format", type: "multi", options: ["Vertical 9:16", "Square 1:1", "Landscape 16:9", "4K"] },
      { key: "turnaround", label: "Expected turnaround per video", type: "text", max: 120 },
      references,
      { key: "footageFiles", label: "Sample footage or brand files", type: "files", hint: "Small samples only. Send large footage through a shared drive link above." },
    ],
  },
  {
    service: "digital-marketing", title: "Digital marketing requirements", version: 1,
    intro: "Your goals, channels and budget, so we plan the right campaigns.",
    questions: [
      { key: "goals", label: "Marketing goals", type: "textarea", required: true, max: 2000 },
      { key: "channels", label: "Channels", type: "multi", options: ["Instagram", "Facebook", "Google Ads", "YouTube", "LinkedIn", "SEO", "Email", "WhatsApp"], required: true },
      { key: "budget", label: "Monthly advertising budget (paid to the platforms)", type: "text", max: 120 },
      { key: "audience", label: "Target audience and locations", type: "textarea", required: true, max: 2000 },
      { key: "current", label: "What has worked or not worked before?", type: "textarea", max: 2000 },
      { key: "handles", label: "Your social media pages", type: "textarea", max: 1000, hint: "Links only. To give us access, add hello@worksbeyond.com from inside each platform." },
      assets,
    ],
  },
];

export const formFor = (service: string) => FORMS.find((f) => f.service === service);
export const formTitle = (service: string) => formFor(service)?.title ?? service;
