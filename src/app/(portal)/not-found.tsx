import Link from "next/link";
import { AuthFrame } from "@/portal/components/AuthFrame";

export default function NotFound() {
  return (
    <AuthFrame eyebrow="Not found" title="This page does not exist" intro="It may have moved, or the link may have changed. If a link from us stopped working, message us on WhatsApp and we will send a new one.">
      <Link href="/" className="btn btn-dark w-full">Go to the Works Beyond website</Link>
    </AuthFrame>
  );
}
