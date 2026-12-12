import { NextResponse } from "next/server";
import { requireResearcherApiSession } from "@/lib/auth/authorization";
import { changeResearcherPassword } from "@/lib/auth/researcher-directory";

export async function POST(request: Request) {
  const session = await requireResearcherApiSession();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 });
  }

  let payload: { currentPassword?: string; newPassword?: string };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return NextResponse.json({ ok: false, message: "Invalid request payload." }, { status: 400 });
  }

  const result = changeResearcherPassword({
    email: session.email,
    currentPassword: payload.currentPassword ?? "",
    newPassword: payload.newPassword ?? "",
  });
  if (!result.ok) {
    return NextResponse.json({ ok: false, message: result.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
