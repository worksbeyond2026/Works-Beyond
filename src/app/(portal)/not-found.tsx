import Link from "next/link";
import { AuthFrame } from "@/portal/components/AuthFrame";

export default function NotFound() {
  return (
    <AuthFrame eyebrow="Not found" title="This page does not exist" intro="It may have moved, or you may not have access to it.">
      <Link href="/portal" className="btn btn-dark w-full">Go to my portal</Link>
    </AuthFrame>
  );
}
