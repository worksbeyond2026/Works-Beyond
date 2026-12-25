import type { Metadata } from "next";
import Link from "next/link";
import { requireClient } from "@/portal/server/auth/session";
import { ownAssets } from "@/portal/server/care/requests";
import { ownCare } from "@/portal/server/care/amc";
import { SimpleForm, type FieldDef } from "@/portal/components/delivery/Forms";
import { FileUploader } from "@/portal/components/delivery/FileUploader";
import { submitRequestAction } from "../../actions";

export const metadata: Metadata = { title: "Request a website update" };

export default async function NewRequest() {
  const me = await requireClient();
  const [assets, care] = await Promise.all([ownAssets(me), ownCare(me)]);
  const current = care.find((a) => a.current);
  const v = current?.versions[0];
  return (
    <>
      <nav aria-label="Breadcrumb" className="text-sm text-slate"><Link href="/portal/care" className="hover:text-ink">Website care</Link> <span aria-hidden>/</span> New request</nav>
      <h1 className="mt-4 text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold">Request a website update</h1>
      <p className="mt-2 max-w-[62ch] text-slate">{current?.balance ? `You have ${current.balance.remaining} complimentary minor update${current.balance.remaining === 1 ? "" : "s"} left this year. ` : ""}We review every request and tell you before anything is charged: larger changes get a separate quotation for you to approve.</p>
      {v ? <p className="mt-3 max-w-[62ch] rounded-2xl bg-panel p-4 text-sm"><span className="font-semibold">One minor update: </span>{v.minorDefinition}</p> : null}
      <section className="card mt-6 max-w-3xl p-6 md:p-8">
        <SimpleForm idPrefix="ur" action={submitRequestAction} submit="Send request" tone="btn-orange" columns={2} fields={[
          ...(assets.length ? [{ name: "assetId", label: "Which website", type: "select", value: assets[0]!.id, options: [...assets.map((a) => [a.id, a.name] as const), ["", "Something else"]] } as FieldDef] : []),
          { name: "priority", label: "How urgent", type: "select", value: "NORMAL", options: [["LOW", "Whenever convenient"], ["NORMAL", "Normal"], ["HIGH", "Urgent"]] },
          { name: "title", label: "Short title", required: true, maxLength: 160, wide: true, placeholder: "Update the opening hours" },
          { name: "description", label: "What should change", type: "textarea", rows: 4, required: true, maxLength: 6000 },
          { name: "pageUrl", label: "Page address", type: "url", placeholder: "https://", wide: true },
          { name: "currentContent", label: "What it says now", type: "textarea", rows: 3, maxLength: 6000 },
          { name: "newContent", label: "What it should say", type: "textarea", rows: 3, maxLength: 6000 },
          { name: "instructions", label: "Anything else we should know", type: "textarea", rows: 2, maxLength: 3000 },
        ]} extra={<div><FileUploader purpose="care" maxMb={25} mode="attach" label="Attach images or files" /><p className="hint mt-2">Never send passwords or login codes here. If we need access, we will arrange it safely.</p></div>} />
      </section>
    </>
  );
}
