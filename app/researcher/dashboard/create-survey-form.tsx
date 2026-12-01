"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

type CreateSurveyModalProps = {
  open: boolean;
  onClose: () => void;
};

type CreateMode = "blank" | "pilot" | "import";

type ImportWarning = {
  severity: "info" | "warning";
  message: string;
};

export function CreateSurveyModal({ open, onClose }: CreateSurveyModalProps) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<CreateMode>("blank");
  const [file, setFile] = useState<File | null>(null);
  const [pastedText, setPastedText] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<ImportWarning[]>([]);
  const [submitting, setSubmitting] = useState(false);

  if (!open) {
    return null;
  }

  const resetAndClose = () => {
    setTitle("");
    setMode("blank");
    setFile(null);
    setPastedText("");
    setMessage(null);
    setWarnings([]);
    onClose();
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setMessage(null);
    setWarnings([]);
    try {
      if (mode === "import") {
        const form = new FormData();
        if (title.trim()) {
          form.set("title", title.trim());
        }
        if (file) {
          form.set("file", file);
        }
        if (pastedText.trim()) {
          form.set("text", pastedText.trim());
        }
        const response = await fetch("/api/surveys/import", {
          method: "POST",
          body: form,
        });
        const payload = (await response.json()) as {
          ok?: boolean;
          message?: string;
          survey?: { id: string };
          warnings?: ImportWarning[];
        };
        if (!response.ok || !payload.ok || !payload.survey) {
          setMessage(payload.message ?? "Failed to import survey.");
          return;
        }
        setWarnings(payload.warnings ?? []);
        onClose();
        router.push(`/researcher/surveys/${payload.survey.id}`);
        router.refresh();
        return;
      }

      const response = await fetch("/api/surveys", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || "Untitled survey",
          template: mode,
          description:
            mode === "pilot"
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
      resetAndClose();
      router.push(`/researcher/surveys/${payload.survey.id}`);
      router.refresh();
    } catch {
      setMessage(
        mode === "import"
          ? "Failed to import due to a network/server error."
          : "Failed to create survey due to a network/server error.",
      );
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
        onClick={resetAndClose}
      />
      <form
        onSubmit={onSubmit}
        className="relative flex max-h-[90vh] w-full max-w-[520px] flex-col gap-[18px] overflow-auto rounded-2xl bg-white p-7 shadow-[0_20px_60px_rgba(15,23,42,0.25)]"
      >
        <h2 className="m-0 text-xl font-semibold tracking-[-0.02em]">New survey</h2>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Title {mode === "import" ? "(optional — detected from document)" : ""}
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={
              mode === "import" ? "Leave blank to use document title" : "Campus wellbeing pilot"
            }
            className="h-11 rounded-[10px] border border-gitter-line-strong px-3 text-[15px] outline-none focus:border-gitter-blue focus:outline focus:outline-2 focus:outline-gitter-blue-ring"
          />
        </label>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setMode("blank")}
            className={`rounded-xl border-[1.5px] px-4 py-3.5 text-left ${
              mode === "blank"
                ? "border-gitter-blue bg-gitter-blue-soft"
                : "border-gitter-line bg-white"
            }`}
          >
            <div className="text-[14.5px] font-semibold">Blank survey</div>
            <div className="mt-0.5 text-[13px] leading-snug text-gitter-muted">
              Start empty and build questions in the editor.
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMode("pilot")}
            className={`rounded-xl border-[1.5px] px-4 py-3.5 text-left ${
              mode === "pilot"
                ? "border-gitter-blue bg-gitter-blue-soft"
                : "border-gitter-line bg-white"
            }`}
          >
            <div className="text-[14.5px] font-semibold">Research methods pilot</div>
            <div className="mt-0.5 text-[13px] leading-snug text-gitter-muted">
              Includes branching, Likert, ranking, and matrix examples.
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMode("import")}
            className={`rounded-xl border-[1.5px] px-4 py-3.5 text-left ${
              mode === "import"
                ? "border-gitter-blue bg-gitter-blue-soft"
                : "border-gitter-line bg-white"
            }`}
          >
            <div className="text-[14.5px] font-semibold">Import from document</div>
            <div className="mt-0.5 text-[13px] leading-snug text-gitter-muted">
              Upload a Word (.docx) instrument or paste text from Google Docs, then refine.
            </div>
          </button>
        </div>

        {mode === "import" ? (
          <div className="flex flex-col gap-3 rounded-[14px] border border-gitter-line bg-[#f8fafc] p-4">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Word document
              <input
                type="file"
                accept=".docx,.txt,.md,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                className="text-[13.5px] text-gitter-muted file:mr-3 file:rounded-lg file:border-0 file:bg-gitter-blue file:px-3 file:py-2 file:text-[13px] file:font-medium file:text-white"
              />
            </label>
            <div className="text-center text-[12.5px] text-gitter-muted">or paste text</div>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Instrument text
              <textarea
                value={pastedText}
                onChange={(event) => setPastedText(event.target.value)}
                rows={6}
                placeholder={"Title: …\nSection 1: …\n• Question? (single select)\n• Option A\n• Option B"}
                className="rounded-[10px] border border-gitter-line-strong px-3 py-2.5 font-mono text-[12.5px] leading-5 outline-none focus:border-gitter-blue focus:outline focus:outline-2 focus:outline-gitter-blue-ring"
              />
            </label>
            <p className="m-0 text-[12.5px] leading-5 text-gitter-muted">
              Best results when sections, type hints (single select / select all / Likert), and
              branch notes like “Yes → continue to Section 3” are explicit. You can fix anything in
              the editor afterward.
            </p>
          </div>
        ) : null}

        {message ? <p className="m-0 text-sm text-gitter-danger">{message}</p> : null}
        {warnings.length > 0 ? (
          <ul className="m-0 list-disc space-y-1 pl-5 text-[13px] text-gitter-muted-2">
            {warnings.slice(0, 6).map((warning) => (
              <li key={warning.message}>{warning.message}</li>
            ))}
          </ul>
        ) : null}

        <div className="flex justify-end gap-2.5">
          <button
            type="button"
            onClick={resetAndClose}
            className="h-[42px] rounded-[10px] border border-[#dbe1ea] bg-white px-[18px] text-[14.5px]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={
              submitting || (mode === "import" && !file && !pastedText.trim())
            }
            className="h-[42px] rounded-[10px] bg-gitter-blue px-5 text-[14.5px] font-medium text-white hover:bg-gitter-blue-hover disabled:opacity-60"
          >
            {submitting
              ? mode === "import"
                ? "Importing..."
                : "Creating..."
              : mode === "import"
                ? "Import draft"
                : "Create survey"}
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
        className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-gitter-blue px-5 text-[15px] font-medium text-white hover:bg-gitter-blue-hover"
      >
        <span className="text-lg leading-none">+</span>
        New survey
      </button>
      <CreateSurveyModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}
