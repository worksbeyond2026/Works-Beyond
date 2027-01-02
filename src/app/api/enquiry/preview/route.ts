import type { NextRequest } from "next/server";
import { customerEmail, enquiryRef, hostedAssets, receivedAt, teamEmail } from "@/lib/email/templates";
import type { Enquiry } from "@/lib/enquiry";

/** Development-only preview of the enquiry emails: /api/enquiry/preview?type=team|customer */
const sample: Enquiry = {
  services: ["websites", "branding"],
  budget: "₹25,000 to ₹1 lakh",
  timeline: "Within 1 to 3 months",
  message: "Sample enquiry for previewing the email design.\nWe run a bakery in Kondapur and want a new identity and a website that takes orders.",
  name: "Sample Customer",
  email: "customer@example.com",
  phone: "+91 90000 00000",
  company: "Sample Bakery",
  contactPref: "WhatsApp",
  consent: true,
  website: "",
  startedAt: 1,
};

export async function GET(req: NextRequest) {
  if (process.env.NODE_ENV === "production") return new Response("Not found", { status: 404 });
  const meta = { ref: enquiryRef(), at: receivedAt() };
  const assets = hostedAssets(req.nextUrl.origin);
  const mail = req.nextUrl.searchParams.get("type") === "customer" ? customerEmail(sample, meta, assets) : teamEmail(sample, meta, assets);
  return new Response(mail.html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
