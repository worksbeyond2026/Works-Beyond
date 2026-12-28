import Link from "next/link";

/** Opens the client's "Send by link" form with this record already chosen. */
export function SendByLink({ clientId, purpose, id, dark = true }: { clientId: string; purpose: string; id: string; dark?: boolean }) {
  return (
    <Link href={`/admin/clients/${clientId}?send=${purpose}:${id}#links`} className={`btn btn-sm mt-4 ${dark ? "btn-orange" : "btn-dark"}`}>Send to the client by link</Link>
  );
}
