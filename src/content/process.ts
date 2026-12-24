/** The studio process — a genuine sequence, so it is numbered. */
export const processSteps = [
  {
    title: "Discover",
    line: "We start with your business, not our portfolio.",
    body: "A conversation about goals, customers, competitors and constraints. We leave with a clear brief, a scope and a timeline you agree to before any work begins.",
    output: ["Project brief", "Scope & timeline", "Fixed proposal"],
  },
  {
    title: "Define",
    line: "The idea, sharpened until it holds.",
    body: "Positioning, structure and direction. For a brand that means concepts; for a website or app, journeys and wireframes; for video, a script and scene plan.",
    output: ["Strategy & concepts", "Wireframes or scripts", "Direction sign-off"],
  },
  {
    title: "Design & build",
    line: "Where it becomes real.",
    body: "Designers, developers, editors and marketers work from the same brief in the same studio. You review working progress at agreed milestones, not a surprise at the end.",
    output: ["Designs & prototypes", "Working builds", "Milestone reviews"],
  },
  {
    title: "Launch & grow",
    line: "Impact is measured after launch.",
    body: "We launch, test on real devices and hand over everything you own. Then we can keep going: marketing, automation, improvements and support.",
    output: ["Launch & handover", "Training", "Ongoing support"],
  },
] as const;
