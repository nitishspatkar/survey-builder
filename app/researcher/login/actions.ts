"use server";

import { redirect } from "next/navigation";
import {
  clearResearcherSession,
  createResearcherSession,
  getResearcherSession,
} from "@/lib/auth/session";
import { authenticateResearcher } from "@/lib/auth/researcher-directory";
import { safeNextPath } from "@/lib/auth/next-path";

export type LoginActionState = {
  error: string | null;
};

export async function loginResearcher(
  _prevState: LoginActionState,
  formData: FormData,
): Promise<LoginActionState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const next = safeNextPath(String(formData.get("next") ?? ""));

  const invalid = "Invalid email or password.";
  if (!email || !password) {
    return { error: invalid };
  }

  const researcher = authenticateResearcher(email, password);
  if (!researcher) {
    return { error: invalid };
  }

  await createResearcherSession({
    email: researcher.email,
    role: researcher.role,
    displayName: researcher.displayName,
    assignedSurveyIds: researcher.assignedSurveyIds,
  });

  redirect(next ?? "/researcher/dashboard");
}

export async function logoutResearcher(): Promise<void> {
  await clearResearcherSession();
  redirect("/researcher/login");
}

export async function redirectIfAuthenticated(nextPath?: string | null): Promise<void> {
  const session = await getResearcherSession();
  if (session) {
    redirect(safeNextPath(nextPath) ?? "/researcher/dashboard");
  }
}

