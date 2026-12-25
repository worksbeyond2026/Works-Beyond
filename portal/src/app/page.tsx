import { redirect } from "next/navigation";
import { getActor } from "@/server/auth/session";

export default async function Home() {
  const actor = await getActor();
  if (actor?.role === "ADMIN") redirect("/admin");
  if (actor?.role === "CLIENT") redirect("/portal");
  redirect("/sign-in");
}
