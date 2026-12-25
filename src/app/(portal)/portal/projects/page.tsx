import type { Metadata } from "next";
import Link from "next/link";
import { requireClient } from "@/portal/server/auth/session";
import { listOwnProjects } from "@/portal/server/projects/service";
import { progressOf, projectStatusLabel } from "@/portal/server/projects/rules";
import { EmptyState, ProgressBar, StatusBadge, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Projects" };

export default async function PortalProjects() {
  const me = await requireClient();
  const projects = await listOwnProjects(me);
  return (
    <>
      <p className="eyebrow">Projects</p>
      <h1 className="mt-2 text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold">Your projects</h1>
      {projects.length ? (
        <ul className="mt-8 grid gap-4 md:grid-cols-2">
          {projects.map((p) => (
            <li key={p.id}>
              <Link href={`/portal/projects/${p.id}`} className="card flex h-full flex-col p-6 transition-transform duration-300 hover:-translate-y-0.5">
                <div className="flex items-start justify-between gap-3"><span className="text-sm text-slate">{p.reference}</span><StatusBadge status={p.status} label={projectStatusLabel[p.status]} /></div>
                <h2 className="mt-3 text-xl font-semibold">{p.name}</h2>
                {p.summary ? <p className="mt-2 line-clamp-2 text-slate">{p.summary}</p> : null}
                <div className="mt-auto pt-6"><ProgressBar value={progressOf(p.milestones)} /></div>
                {p.dueDate ? <p className="mt-3 text-sm text-slate">Target date {formatDate(p.dueDate)}</p> : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="card mt-8"><EmptyState title="No projects yet" body="When your Works Beyond team starts planning your project, it will appear here with its milestones and updates." /></div>
      )}
    </>
  );
}
