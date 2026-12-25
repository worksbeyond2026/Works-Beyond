"use server";
import { redirect } from "next/navigation";
import { acceptInvitation } from "@/server/clients/service";
import { kickJobs } from "@/server/jobs/kick";
import { limitByIp } from "@/server/rate-limit";

export async function acceptInvitationAction(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  if (!(await limitByIp("invite-accept", 10, 600))) redirect(`/invite/${encodeURIComponent(token)}?failed=1`);
  const result = await acceptInvitation(token);
  if (!result) redirect(`/invite/${encodeURIComponent(token)}?failed=1`);
  kickJobs();
  redirect(`/sign-in?activated=1&email=${encodeURIComponent(result.email)}`);
}
