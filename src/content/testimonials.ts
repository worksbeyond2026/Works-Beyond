/**
 * Client testimonials. EMPTY ON PURPOSE: the section is hidden until real, approved feedback exists.
 *
 * Add an entry only with the client's written permission to publish their words (and photo,
 * if `photo` is set). Never paraphrase into something stronger than they said, and never add
 * star ratings or review schema for testimonials collected here.
 */
export type Testimonial = {
  quote: string;
  name: string;
  business: string;
  role?: string;
  /** Square WebP in /public/media/testimonials/, used only with the person's consent. */
  photo?: string;
  /** Project slug from content/work.ts, to link the quote to its case study. */
  project?: string;
  /** Optional hosted video testimonial (e.g. /media/testimonials/name.mp4). */
  video?: { src: string; poster: string; captions?: string };
  /** Must be true, and set by a person who has the client's approval. */
  approved: boolean;
};

/*
 * To publish a review, copy this shape into the array below with the client's real words:
 *
 *   {
 *     quote: "Exactly what the client wrote or said, word for word.",
 *     name: "Client's full name",
 *     role: "Founder",
 *     business: "Their business name",
 *     project: "tiny-treats",        // links the quote to its case study
 *     approved: true,                // only after they agree to it being published
 *   },
 *
 * The section appears on the home and work pages automatically once one entry is approved.
 */
export const testimonials: Testimonial[] = [];

export const publishedTestimonials = () => testimonials.filter((t) => t.approved);
