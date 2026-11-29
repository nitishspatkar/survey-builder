import { redirect } from "next/navigation";
import { getResearcherSession } from "@/lib/auth/session";

export const instant = false;

export default async function Home() {
  const session = await getResearcherSession();
  redirect(session ? "/researcher/dashboard" : "/researcher/login");
}
