import { strokesToSvg, type Stroke } from "@/portal/server/signatures/shared";

/** How a recorded signature looks, for evidence views. Drawn ones are vector paths built from numbers only. */
export function SignatureMark({ method, legalName, typedStyle, strokes, recordId }: { method: "TYPED" | "DRAWN" | "UPLOADED"; legalName: string; typedStyle: string | null; strokes: unknown; recordId: string }) {
  if (method === "TYPED") return <span className={`sig-ink sig-${typedStyle} ${legalName.length > 22 ? "sig-long" : ""} block truncate`}>{legalName}</span>;
  if (method === "DRAWN") return <span className="sig-svg block w-full max-w-[18rem]" dangerouslySetInnerHTML={{ __html: strokesToSvg(strokes as Stroke[]) }} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/api/signatures/image/${recordId}`} alt={`Signature of ${legalName}`} className="max-h-20 max-w-full" />;
}
