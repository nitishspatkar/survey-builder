"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { SurveyStatus } from "@/lib/survey/catalog";

type SurveyRowActionsProps = {
  surveyId: string;
  /** Participant link segment (public slug when set, otherwise the survey id). */
  publicRef: string;
  title: string;
  status: SurveyStatus;
  responseCount: number;
};

export function SurveyRowActions({
  surveyId,
  publicRef,
  title,
  status,
  responseCount,
}: SurveyRowActionsProps) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    const onPointerDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    return () => window.removeEventListener("mousedown", onPointerDown);
  }, [menuOpen]);

  const duplicate = async () => {
    setBusy(true);
    setMessage(null);
    setMenuOpen(false);
    try {
      const response = await fetch(`/api/surveys/${surveyId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "duplicate" }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        message?: string;
        survey?: { id: string };
      };
      if (!response.ok || !payload.ok || !payload.survey) {
        setMessage(payload.message ?? "Duplicate failed.");
        return;
      }
      router.push(`/researcher/surveys/${payload.survey.id}`);
      router.refresh();
    } catch {
      setMessage("Duplicate failed.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/surveys/${surveyId}`, { method: "DELETE" });
      const payload = (await response.json()) as { ok?: boolean; message?: string };
      if (!response.ok || !payload.ok) {
        setMessage(payload.message ?? "Delete failed.");
        return;
      }
      setConfirmDelete(false);
      router.refresh();
    } catch {
      setMessage("Delete failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        <Link
          href={`/researcher/responses/${surveyId}`}
          className="inline-flex h-9 items-center rounded-[9px] border border-[#dbe1ea] bg-white px-3.5 text-sm text-gitter-ink no-underline hover:bg-[#f1f5f9]"
        >
          Responses
        </Link>
        {status === "pilot" ? (
          <Link
            href={`/s/${publicRef}?staff=1`}
            className="inline-flex h-9 items-center rounded-[9px] border border-[#dbe1ea] bg-white px-3.5 text-sm text-gitter-ink no-underline hover:bg-[#f1f5f9]"
          >
            Staff test
          </Link>
        ) : status === "open" ? (
          <Link
            href={`/s/${publicRef}`}
            className="inline-flex h-9 items-center rounded-[9px] border border-[#dbe1ea] bg-white px-3.5 text-sm text-gitter-ink no-underline hover:bg-[#f1f5f9]"
          >
            Open link
          </Link>
        ) : (
          <Link
            href={`/researcher/preview/${surveyId}?mode=all`}
            className="inline-flex h-9 items-center rounded-[9px] border border-[#dbe1ea] bg-white px-3.5 text-sm text-gitter-ink no-underline hover:bg-[#f1f5f9]"
          >
            Preview
          </Link>
        )}
        <Link
          href={`/researcher/surveys/${surveyId}`}
          className="inline-flex h-9 items-center rounded-[9px] bg-gitter-blue-soft px-3.5 text-sm font-medium text-gitter-blue-hover no-underline hover:bg-[#dbe6ff]"
        >
          Edit
        </Link>
        <a
          href={`/researcher/surveys/${surveyId}/instrument`}
          className="inline-flex h-9 items-center rounded-[9px] border border-[#dbe1ea] bg-white px-3.5 text-sm text-gitter-ink no-underline hover:bg-[#f1f5f9]"
        >
          Instrument
        </a>
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            aria-label="More actions"
            onClick={() => setMenuOpen((open) => !open)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[9px] border border-[#dbe1ea] bg-white text-gitter-muted-2 hover:bg-[#f1f5f9]"
          >
            ···
          </button>
          {menuOpen ? (
            <div className="absolute right-0 z-20 mt-1.5 min-w-[160px] rounded-[10px] border border-[#e2e8f0] bg-white p-1 shadow-[0_12px_28px_rgba(15,23,42,0.12)]">
              <a
                href={`/researcher/surveys/${surveyId}/instrument`}
                className="block w-full rounded-lg px-3 py-2.5 text-left text-sm no-underline hover:bg-[#f1f5f9]"
                onClick={() => setMenuOpen(false)}
              >
                Download instrument
              </a>
              <button
                type="button"
                disabled={busy}
                onClick={() => void duplicate()}
                className="block w-full rounded-lg px-3 py-2.5 text-left text-sm hover:bg-[#f1f5f9] disabled:opacity-60"
              >
                Duplicate
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setMenuOpen(false);
                  setConfirmDelete(true);
                }}
                className="block w-full rounded-lg px-3 py-2.5 text-left text-sm text-gitter-danger hover:bg-gitter-danger-soft disabled:opacity-60"
              >
                Delete
              </button>
            </div>
          ) : null}
        </div>
      </div>
      {message ? <p className="m-0 text-xs text-gitter-danger">{message}</p> : null}

      {confirmDelete ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
          <button
            type="button"
            aria-label="Close dialog backdrop"
            className="absolute inset-0 bg-[rgba(11,18,32,0.4)]"
            onClick={() => setConfirmDelete(false)}
          />
          <div className="relative flex w-full max-w-[420px] flex-col gap-4 rounded-2xl bg-white p-7 shadow-[0_20px_60px_rgba(15,23,42,0.25)]">
            <h2 className="m-0 text-xl font-semibold">Delete this survey?</h2>
            <p className="m-0 text-[14.5px] leading-6 text-gitter-muted-2">
              “{title}” and its {responseCount} response{responseCount === 1 ? "" : "s"} will be
              removed permanently.
            </p>
            <div className="mt-2 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="h-[42px] rounded-[10px] border border-[#dbe1ea] bg-white px-[18px] text-[14.5px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void remove()}
                className="h-[42px] rounded-[10px] bg-[#c0352b] px-5 text-[14.5px] font-medium text-white disabled:opacity-60"
              >
                {busy ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
