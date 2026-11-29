import { redirect } from "next/navigation";
import { requireSurveyAccess } from "@/lib/auth/authorization";

type ResponseDetailPageProps = {
  params: Promise<{ surveyId: string; responseId: string }>;
};

export const instant = false;

export default async function ResponseDetailPage({ params }: ResponseDetailPageProps) {
  const { surveyId, responseId } = await params;
  await requireSurveyAccess(surveyId);
  redirect(`/researcher/responses/${surveyId}?response=${encodeURIComponent(responseId)}`);
}
