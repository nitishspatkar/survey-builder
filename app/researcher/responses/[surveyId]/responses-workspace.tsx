"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { statusLabel, statusTone } from "@/components/gitter/brand";
import type { AbandonmentStats } from "@/lib/survey/attempt-stats";
import type { SurveyRecord } from "@/lib/survey/catalog";
import type { SurveyResponseRecord } from "@/lib/survey/responses";
import { computeVisibleQuestionIds } from "@/lib/survey/runtime";
import { formatDurationMinutes } from "@/lib/survey/timing";
import { isFileUploadAnswer } from "@/lib/survey/uploads/constants";
import { ResearcherHelpLink } from "@/components/researcher/help-link";
import { ExportDialog } from "./export-dialog";

type ResponsesWorkspaceProps = {
  survey: SurveyRecord;
  responses: SurveyResponseRecord[];
  responseIdentities?: Record<string, { inviteEmail?: string }>;
  abandonment: { live: AbandonmentStats; pilot: AbandonmentStats };
  initialSelectedId?: string | null;
};

function responseMatchesQuery(
  response: SurveyResponseRecord,
  query: string,
  inviteEmail?: string,
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return true;
  }
  if (response.id.toLowerCase().includes(needle)) {
    return true;
  }
  if (inviteEmail?.toLowerCase().includes(needle)) {
    return true;
  }
  return Object.values(response.answers).some((value) =>
    String(formatAnswer(value) ?? "")
      .toLowerCase()
      .includes(needle),
  );
}

type RunKind = "pilot" | "live";

function formatPercent(rate: number | null): string {
  return rate == null ? "—" : `${Math.round(rate * 100)}%`;
}

function formatAnswer(value: unknown): string | null {
  if (value == null || value === "") {
    return null;
  }
  if (isFileUploadAnswer(value)) {
    return value.files.map((file) => file.originalName).join("\n");
  }
  if (Array.isArray(value)) {
    return value.map(String).join("\n");
  }
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .map(([key, item]) => `${key}: ${String(item)}`)
      .join("\n");
  }
  return String(value);
}

function RunStats({
  stats,
}: {
  stats: AbandonmentStats;
}) {
  return (
    <div className="flex flex-wrap gap-x-9 gap-y-4">
      <div>
        <div className="text-[26px] font-semibold tracking-[-0.02em]">{stats.started}</div>
        <div className="text-[13px] text-gitter-muted">Started</div>
      </div>
      <div>
        <div className="text-[26px] font-semibold tracking-[-0.02em]">{stats.completed}</div>
        <div className="text-[13px] text-gitter-muted">Completed</div>
      </div>
      <div>
        <div className="text-[26px] font-semibold tracking-[-0.02em]">{stats.abandoned}</div>
        <div className="text-[13px] text-gitter-muted">Abandoned</div>
      </div>
      <div>
        <div className="text-[26px] font-semibold tracking-[-0.02em]">{stats.inProgress}</div>
        <div className="text-[13px] text-gitter-muted">In progress</div>
      </div>
      <div>
        <div className="text-[26px] font-semibold tracking-[-0.02em]">
          {formatPercent(stats.completionRate)}
        </div>
        <div className="text-[13px] text-gitter-muted">Completion rate</div>
      </div>
      <div>
        <div className="text-[26px] font-semibold tracking-[-0.02em]">
          {formatPercent(stats.abandonmentRate)}
        </div>
        <div className="text-[13px] text-gitter-muted">Abandonment rate</div>
      </div>
      <div>
        <div className="text-[26px] font-semibold tracking-[-0.02em]">
          {stats.mobile}/{stats.desktop}
        </div>
        <div className="text-[13px] text-gitter-muted">
          Mobile / desktop
          {stats.unknownDevice > 0 ? ` · ${stats.unknownDevice} unknown` : ""}
        </div>
      </div>
    </div>
  );
}

function ResponseTable({
  survey,
  responses,
  selectedId,
  emptyLabel,
  onSelect,
}: {
  survey: SurveyRecord;
  responses: SurveyResponseRecord[];
  selectedId: string | null;
  emptyLabel: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="overflow-hidden rounded-[12px] border border-gitter-line">
      <div className="grid grid-cols-[90px_1fr_100px_100px_110px_100px] gap-3 border-b border-gitter-line bg-[#f9fafc] px-5 py-3 text-[12.5px] font-medium text-gitter-muted">
        <span>ID</span>
        <span>Submitted</span>
        <span>Duration</span>
        <span>Answered</span>
        <span>Device</span>
        <span>Status</span>
      </div>
      {responses.length === 0 ? (
        <div className="px-5 py-8 text-sm text-gitter-muted">{emptyLabel}</div>
      ) : (
        responses.map((response) => {
          const answered = computeVisibleQuestionIds(survey, response.answers).filter(
            (id) => response.answers[id] != null && response.answers[id] !== "",
          ).length;
          const active = response.id === selectedId;
          return (
            <button
              key={response.id}
              type="button"
              onClick={() => onSelect(response.id)}
              className={`grid w-full grid-cols-[90px_1fr_100px_100px_110px_100px] gap-3 border-t border-gitter-line-soft px-5 py-4 text-left text-sm text-gitter-ink hover:bg-[#f4f7fc] ${
                active ? "bg-[#eef3ff]" : "bg-white"
              }`}
            >
              <span className="font-mono text-xs text-gitter-blue">
                {response.id.slice(0, 8)}
              </span>
              <span>{new Date(response.submittedAt).toLocaleString()}</span>
              <span>{formatDurationMinutes(response.durationMs)}</span>
              <span>
                {answered}/{survey.questions.length}
              </span>
              <span className="capitalize text-gitter-muted">
                {response.device ?? "—"}
              </span>
              <span className={response.excluded ? "text-gitter-warn" : "text-gitter-ok"}>
                {response.excluded ? "Excluded" : "Included"}
              </span>
            </button>
          );
        })
      )}
    </div>
  );
}

function RunPanel({
  survey,
  kind,
  stats,
  responses,
  selectedId,
  onSelect,
  limitExportToListed = false,
}: {
  survey: SurveyRecord;
  kind: RunKind;
  stats: AbandonmentStats;
  responses: SurveyResponseRecord[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  limitExportToListed?: boolean;
}) {
  const included = responses.filter((response) => !response.excluded).length;
  const promptFor = (questionId: string | null) => {
    if (questionId == null) {
      return "Left before answering anything";
    }
    const question = survey.questions.find((item) => item.id === questionId);
    return question ? `${question.id} · ${question.prompt}` : questionId;
  };
  const maxDrop = Math.max(1, ...stats.dropOff.map((entry) => entry.count));
  const isPilot = kind === "pilot";

  return (
    <section className="rounded-[14px] border border-gitter-line bg-white px-6 py-5">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="m-0 text-[17px] font-semibold">
            {isPilot ? "Pilot" : "Live survey"}
          </h2>
          <p className="mt-1 mb-0 text-[12.5px] text-gitter-muted">
            {isPilot
              ? "Invited pilot testers only · abandoned = no activity for 30 min"
              : "Published participants · abandoned = no activity for 30 min · no partial answers stored"}
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-8">
          <div>
            <div className="text-[26px] font-semibold tracking-[-0.02em]">{responses.length}</div>
            <div className="text-[13px] text-gitter-muted">Submitted</div>
          </div>
          <div>
            <div className="text-[26px] font-semibold tracking-[-0.02em]">{included}</div>
            <div className="text-[13px] text-gitter-muted">Included in export</div>
          </div>
          <ExportDialog
            survey={survey}
            responses={responses}
            run={kind}
            limitToListed={limitExportToListed}
          />
        </div>
      </div>

      <RunStats stats={stats} />

      {stats.dropOff.length > 0 ? (
        <div className="mt-5 border-t border-gitter-line-soft pt-4">
          <div className="mb-2 text-[13px] font-medium text-gitter-muted">
            Where people stopped
          </div>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {stats.dropOff.map((entry) => (
              <li
                key={entry.questionId ?? "__start__"}
                className="grid grid-cols-[1fr_120px_32px] items-center gap-3 text-[13.5px]"
              >
                <span className="truncate">{promptFor(entry.questionId)}</span>
                <span className="h-2 overflow-hidden rounded-full bg-[#eef2f7]">
                  <span
                    className="block h-full rounded-full bg-gitter-blue"
                    style={{ width: `${Math.round((entry.count / maxDrop) * 100)}%` }}
                  />
                </span>
                <span className="text-right font-mono text-xs text-gitter-muted">
                  {entry.count}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {stats.started === 0 ? (
        <p className="mb-0 mt-4 text-[13px] text-gitter-muted">
          {isPilot
            ? "Add pilot testers on the Publish tab and share their personalized links. Staff tests do not count here."
            : "Live starts appear after the survey is published. Earlier submissions from before start tracking are not counted here."}
        </p>
      ) : null}

      <div className="mt-5">
        <ResponseTable
          survey={survey}
          responses={responses}
          selectedId={selectedId}
          emptyLabel={isPilot ? "No pilot responses yet." : "No live responses yet."}
          onSelect={onSelect}
        />
      </div>
    </section>
  );
}

export function ResponsesWorkspace({
  survey,
  responses,
  responseIdentities = {},
  abandonment,
  initialSelectedId = null,
}: ResponsesWorkspaceProps) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);
  const [lookup, setLookup] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const selected = useMemo(
    () => responses.find((response) => response.id === selectedId) ?? null,
    [responses, selectedId],
  );
  const tone = statusTone(survey.status);
  const visible = selected
    ? new Set(computeVisibleQuestionIds(survey, selected.answers))
    : new Set<string>();
  const studyResponses = responses.filter((response) => !response.staffTest);
  const matchesLookup = (response: SurveyResponseRecord) =>
    responseMatchesQuery(response, lookup, responseIdentities[response.id]?.inviteEmail);
  const pilotResponses = studyResponses
    .filter((response) => response.pilot)
    .filter(matchesLookup);
  const liveResponses = studyResponses
    .filter((response) => !response.pilot)
    .filter(matchesLookup);
  const liveFirst = survey.status === "open" || survey.status === "closed";

  const toggleExcluded = async () => {
    if (!selected) {
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/surveys/${survey.id}/responses/${selected.id}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ excluded: !selected.excluded }),
        },
      );
      const payload = (await response.json()) as { ok?: boolean; message?: string };
      if (!response.ok || !payload.ok) {
        setMessage(payload.message ?? "Update failed.");
        return;
      }
      router.refresh();
    } catch {
      setMessage("Update failed.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!selected) {
      return;
    }
    if (!window.confirm("Delete this response permanently?")) {
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/surveys/${survey.id}/responses/${selected.id}`,
        { method: "DELETE" },
      );
      const payload = (await response.json()) as { ok?: boolean; message?: string };
      if (!response.ok || !payload.ok) {
        setMessage(payload.message ?? "Delete failed.");
        return;
      }
      setSelectedId(null);
      router.refresh();
    } catch {
      setMessage("Delete failed.");
    } finally {
      setBusy(false);
    }
  };

  const panels = liveFirst
    ? (["live", "pilot"] as const)
    : (["pilot", "live"] as const);

  return (
    <div className="min-h-screen bg-gitter-canvas">
      <header className="flex h-[58px] items-center gap-4 border-b border-gitter-line bg-white px-5">
        <Link
          href="/researcher/dashboard"
          className="rounded-lg px-2.5 py-2 text-sm text-gitter-muted-2 no-underline hover:bg-[#eef2f7]"
        >
          ← Surveys
        </Link>
        <div className="max-w-[320px] truncate text-[15px] font-semibold">{survey.title}</div>
        <span className={`rounded-full px-2.5 py-0.5 text-[12.5px] font-medium ${tone.bg} ${tone.fg}`}>
          {statusLabel(survey.status)}
        </span>
        <div className="flex-1" />
        <Link
          href={`/researcher/surveys/${survey.id}`}
          className="rounded-[9px] px-3.5 py-2 text-sm text-gitter-muted-2 no-underline hover:bg-[#eef2f7]"
        >
          Edit
        </Link>
        <ResearcherHelpLink className="rounded-[9px] px-3.5 py-2 text-sm text-gitter-muted-2 no-underline hover:bg-[#eef2f7]" />
      </header>

      <main className="mx-auto flex w-full max-w-[1040px] flex-col gap-6 px-8 py-14">
        <div>
          <h1 className="m-0 text-[32px] font-semibold tracking-[-0.025em]">Responses</h1>
          <p className="mt-1.5 text-[14.5px] text-gitter-muted">
            {statusLabel(survey.status)}
            {survey.settings?.openDate ? ` · opened ${survey.settings.openDate}` : ""}
            {" · "}
            Pilot and live runs are counted separately.
          </p>
        </div>

        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Find one response
          <input
            type="search"
            value={lookup}
            onChange={(event) => setLookup(event.target.value)}
            placeholder="Email, response ID, or an answer such as a contact address"
            className="h-11 rounded-[10px] border border-gitter-line-strong bg-white px-3 text-[15px] outline-none focus:border-gitter-blue"
          />
          <span className="font-normal text-[13px] leading-5 text-gitter-muted">
            Use this when one person asks for their data. Open the matching response to
            review, download, or delete it.
          </span>
        </label>

        {panels.map((kind) => (
          <RunPanel
            key={kind}
            survey={survey}
            kind={kind}
            stats={kind === "pilot" ? abandonment.pilot : abandonment.live}
            responses={kind === "pilot" ? pilotResponses : liveResponses}
            selectedId={selectedId}
            onSelect={setSelectedId}
            limitExportToListed={Boolean(lookup.trim())}
          />
        ))}
      </main>

      {selected ? (
        <div className="fixed inset-0 z-50 flex justify-end">
          <button
            type="button"
            aria-label="Close response detail"
            className="absolute inset-0 bg-[rgba(11,18,32,0.35)]"
            onClick={() => setSelectedId(null)}
          />
          <aside className="relative flex h-full w-full max-w-[520px] flex-col bg-white shadow-[-12px_0_40px_rgba(15,23,42,0.15)]">
            <div className="flex items-start justify-between gap-3 border-b border-[#eef1f6] px-7 py-6">
              <div>
                <div className="font-mono text-sm text-gitter-blue">{selected.id}</div>
                <div className="mt-1 text-[13.5px] text-gitter-muted">
                  Submitted {new Date(selected.submittedAt).toLocaleString()}
                  {" · "}
                  {formatDurationMinutes(selected.durationMs)}
                  {selected.pilot ? " · Pilot response" : " · Live response"}
                  {responseIdentities[selected.id]?.inviteEmail
                    ? ` · ${responseIdentities[selected.id]?.inviteEmail}`
                    : ""}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setSelectedId(null)}
                className="flex h-[34px] w-[34px] items-center justify-center rounded-lg text-lg hover:bg-[#eef2f7]"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 overflow-auto px-7 py-2">
              {survey.questions.map((question) => {
                const shown = visible.has(question.id);
                const rawAnswer = selected.answers[question.id];
                const answer = formatAnswer(rawAnswer);
                const other = formatAnswer(selected.answers[`${question.id}__other`]);
                let display = answer;
                let muted = false;
                if (!shown) {
                  display = "Not shown";
                  muted = true;
                } else if (answer == null) {
                  display = "No answer";
                  muted = true;
                } else if (other) {
                  display = `${answer}\n(${other})`;
                }
                const files =
                  question.type === "file_upload" && shown && isFileUploadAnswer(rawAnswer)
                    ? rawAnswer.files
                    : null;
                return (
                  <div
                    key={question.id}
                    className="flex flex-col gap-1.5 border-b border-[#eef1f6] py-4"
                  >
                    <div className="text-[13.5px] text-gitter-muted">
                      <span className="font-mono text-gitter-blue">{question.id}</span>{" "}
                      {question.prompt}
                    </div>
                    {files ? (
                      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                        {files.map((file) => (
                          <li key={file.fileId}>
                            <a
                              href={`/api/surveys/${survey.id}/files/${file.fileId}`}
                              className="text-[15px] text-gitter-blue hover:underline"
                            >
                              {file.originalName}
                            </a>
                            <span className="ml-2 text-[12.5px] text-gitter-muted">
                              {Math.max(1, Math.round(file.sizeBytes / 1024))} KB
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div
                        className={`whitespace-pre-line text-[15px] leading-6 ${
                          muted ? "text-[#94a3b8]" : "text-gitter-ink"
                        }`}
                      >
                        {display}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2.5 border-t border-[#eef1f6] px-7 py-4">
              <a
                href={`/researcher/responses/${survey.id}/export?format=csv&responseId=${encodeURIComponent(selected.id)}`}
                className="inline-flex h-10 items-center rounded-[10px] border border-[#dbe1ea] bg-white px-4 text-sm no-underline hover:bg-[#f1f5f9]"
              >
                Download this response
              </a>
              <button
                type="button"
                disabled={busy}
                onClick={() => void toggleExcluded()}
                className="h-10 rounded-[10px] border border-[#dbe1ea] bg-white px-4 text-sm hover:bg-[#f1f5f9] disabled:opacity-60"
              >
                {selected.excluded ? "Include in export" : "Exclude from export"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void remove()}
                className="h-10 rounded-[10px] border border-[#f0c6c2] bg-white px-4 text-sm text-gitter-danger hover:bg-gitter-danger-soft disabled:opacity-60"
              >
                Delete response
              </button>
              {message ? <span className="text-sm text-gitter-danger">{message}</span> : null}
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  );
}
