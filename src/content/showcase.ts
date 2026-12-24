/**
 * Visual showcase content: per-service 3D renders (made in-house) and tints.
 */

export type HeroSlide = {
  service: string; // service slug
  word: string;    // the big uppercase word
  accent: string;  // the italic serif line
  image: { src: string; small: string; thumb: string; w: number; h: number; alt: string };
  tint: string;    // soft backdrop colour behind the object
};

const obj = (name: string, alt: string, big = true) => ({
  src: `/media/objects/${name}/still.webp`,
  small: big ? `/media/objects/${name}/still-720.webp` : `/media/objects/${name}/still.webp`,
  /** 240px — for icon-sized uses (chips, index rows); generated with sharp from still.webp */
  thumb: `/media/objects/${name}/still-240.webp`,
  w: big ? 1080 : 540,
  h: big ? 1000 : 500,
  alt,
});

export const heroSlides: HeroSlide[] = [
  { service: "branding", word: "Branding", accent: "people remember.", tint: "#ECDCC6", image: obj("logo", "A pencil sketching the Works Beyond B beside colour swatches") },
  { service: "websites", word: "Websites", accent: "that work as hard as you.", tint: "#F4D2BC", image: obj("web", "A laptop showing a café website with an orange hero") },
  { service: "mobile-apps", word: "Apps", accent: "for every pocket.", tint: "#DCDCE8", image: obj("app", "Two phones showing a café ordering app", false) },
  { service: "ai-automation", word: "Automation", accent: "that never clocks off.", tint: "#E2E4EA", image: obj("ai", "A friendly white robot with orange eyes waving") },
  { service: "video-editing", word: "Video", accent: "that stops the scroll.", tint: "#E9D9CB", image: obj("video", "A video editing timeline on a monitor beside a clapperboard") },
  { service: "digital-marketing", word: "Marketing", accent: "that brings people in.", tint: "#F1D6C6", image: obj("mkt", "A megaphone beside a phone showing a social post") },
  { service: "software", word: "Software", accent: "shaped around you.", tint: "#DFE1E6", image: obj("soft", "A laptop showing application source code", false) },
  { service: "ui-ux-design", word: "UI / UX", accent: "that feels obvious.", tint: "#E6E0D4", image: obj("site", "A laptop and phone showing the same responsive design") },
];

/** Service slug → object image + tint, used by cards across the site. */
export const serviceVisual = Object.fromEntries(heroSlides.map((s) => [s.service, { image: s.image, tint: s.tint }])) as Record<
  string,
  { image: HeroSlide["image"]; tint: string }
>;
