"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

type CreateSurveyModalProps = {
  open: boolean;
  onClose: () => void;
};

export function CreateSurveyModal({ open, onClose }: CreateSurveyModalProps) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [template, setTemplate] = useState<"blank" | "pilot">("blank");
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) {
    return null;
  }

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setMessage(null);
    try {
      const response = await fetch("/api/surveys", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || "Untitled survey",
          template,
          description:
            template === "pilot"
              ? "Pilot questionnaire for evaluating participant preferences and confidence levels."
              : "",
        }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        message?: string;
        survey?: { id: string };
      };
      if (!response.ok || !payload.ok || !payload.survey) {
        setMessage(payload.message ?? "Failed to create survey.");
        return;
      }
      onClose();
      router.push(`/researcher/surveys/${payload.survey.id}`);
      router.refresh();
    } catch {
      setMessage("Failed to create survey due to a network/server error.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
      <button
        type="button"
        aria-label="Close dialog backdrop"
        className="absolute inset-0 bg-[rgba(11,18,32,0.4)]"
        onClick={onClose}
      />
      <form
        onSubmit={onSubmit}
        className="relative flex w-full max-w-[460px] flex-col gap-[18px] rounded-2xl bg-white p-7 shadow-[0_20px_60px_rgba(15,23,42,0.25)]"
      >
        <h2 className="m-0 text-xl font-semibold tracking-[-0.02em]">New survey</h2>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Title
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Campus wellbeing pilot"
            className="h-11 rounded-[10px] border border-trellis-line-strong px-3 text-[15px] outline-none focus:border-trellis-blue focus:outline focus:outline-2 focus:outline-trellis-blue-ring"
          />
        </label>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setTemplate("blank")}
            className={`rounded-xl border-[1.5px] px-4 py-3.5 text-left ${
              template === "blank"
                ? "border-trellis-blue bg-trellis-blue-soft"
                : "border-trellis-line bg-white"
            }`}
          >
            <div className="text-[14.5px] font-semibold">Blank survey</div>
            <div className="mt-0.5 text-[13px] leading-snug text-trellis-muted">
              Start with one short-text question and edit from there.
            </div>
          </button>
          <button
            type="button"
            onClick={() => setTemplate("pilot")}
            className={`rounded-xl border-[1.5px] px-4 py-3.5 text-left ${
              template === "pilot"
                ? "border-trellis-blue bg-trellis-blue-soft"
                : "border-trellis-line bg-white"
            }`}
          >
            <div className="text-[14.5px] font-semibold">Research methods pilot</div>
            <div className="mt-0.5 text-[13px] leading-snug text-trellis-muted">
              Includes branching, Likert, ranking, and matrix examples.
            </div>
          </button>
        </div>

        {message ? <p className="m-0 text-sm text-trellis-danger">{message}</p> : null}

        <div className="flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-[42px] rounded-[10px] border border-[#dbe1ea] bg-white px-[18px] text-[14.5px]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="h-[42px] rounded-[10px] bg-trellis-blue px-5 text-[14.5px] font-medium text-white hover:bg-trellis-blue-hover disabled:opacity-60"
          >
            {submitting ? "Creating..." : "Create survey"}
          </button>
        </div>
      </form>
    </div>
  );
}

export function NewSurveyButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-trellis-blue px-5 text-[15px] font-medium text-white hover:bg-trellis-blue-hover"
      >
        <span className="text-lg leading-none">+</span>
        New survey
      </button>
      <CreateSurveyModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}
