"use client";

import { useCallback, useEffect, useState } from "react";

type PilotInviteRow = {
  id: string;
  email: string;
  createdAt: string;
  revoked: boolean;
  opened: boolean;
  invitePath: string;
};

type SurveyPilotInvitesPanelProps = {
  surveyId: string;
  surveyStatus: string;
};

export function SurveyPilotInvitesPanel({
  surveyId,
  surveyStatus,
}: SurveyPilotInvitesPanelProps) {
  const [rows, setRows] = useState<PilotInviteRow[]>([]);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`/api/surveys/${surveyId}/pilot-invites`);
      const payload = (await response.json()) as {
        ok?: boolean;
        invites?: PilotInviteRow[];
      };
      if (response.ok && payload.ok && payload.invites) {
        setRows(payload.invites);
      }
    } catch {
      // Ignore load errors; the panel stays empty.
    }
  }, [surveyId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const invite = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    setInviteUrl(null);
    try {
      const response = await fetch(`/api/surveys/${surveyId}/pilot-invites`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        message?: string;
        invitePath?: string | null;
        created?: boolean;
      };
      if (!response.ok || !payload.ok) {
        setMessage(payload.message ?? "Invite failed.");
        return;
      }
      if (payload.invitePath) {
        const url = `${window.location.origin}${payload.invitePath}`;
        setInviteUrl(url);
        setMessage(
          payload.created
            ? "Invite created. Copy the link and send it to them."
            : "Invite already exists. Copy the link and send it again.",
        );
      }
      setEmail("");
      await refresh();
    } catch {
      setMessage("Invite failed.");
    } finally {
      setBusy(false);
    }
  };

  const copyPath = async (invitePath: string) => {
    const url = `${window.location.origin}${invitePath}`;
    setInviteUrl(url);
    await navigator.clipboard.writeText(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
    setMessage("Link copied.");
  };

  const revoke = async (row: PilotInviteRow) => {
    if (!window.confirm(`Revoke the pilot invite for ${row.email}?`)) {
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/surveys/${surveyId}/pilot-invites?id=${encodeURIComponent(row.id)}`,
        { method: "DELETE" },
      );
      const payload = (await response.json()) as { ok?: boolean; message?: string };
      if (!response.ok || !payload.ok) {
        setMessage(payload.message ?? "Revoke failed.");
        return;
      }
      if (inviteUrl?.includes(row.invitePath.split("?")[1] ?? "__none__")) {
        setInviteUrl(null);
      }
      await refresh();
    } catch {
      setMessage("Revoke failed.");
    } finally {
      setBusy(false);
    }
  };

  const pilotActive = surveyStatus === "pilot";

  return (
    <div className="rounded-[14px] border border-gitter-line bg-white p-6">
      <div className="text-[15px] font-semibold">Pilot testers</div>
      <p className="mt-1.5 text-[13.5px] leading-5 text-gitter-muted">
        Enter an email to create a personalized pilot link. Only people who start via these links
        count in pilot completion &amp; abandonment. Your own tests via Preview or the open public
        link do not.
        {!pilotActive ? (
          <>
            {" "}
            Links work once the survey is in <b>pilot</b>.
          </>
        ) : null}
      </p>

      <form
        onSubmit={(event) => void invite(event)}
        className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto]"
      >
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">
          Email
          <input
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="tester@example.org"
            className="h-10 rounded-[10px] border border-gitter-line-strong px-3 text-[14px] font-normal outline-none focus:border-gitter-blue"
          />
        </label>
        <div className="flex items-end">
          <button
            type="submit"
            disabled={busy}
            className="h-10 rounded-[10px] bg-gitter-blue px-4 text-sm font-medium text-white hover:bg-gitter-blue-hover disabled:opacity-60"
            style={{ color: "#ffffff" }}
          >
            {busy ? "Working…" : "Add tester"}
          </button>
        </div>
      </form>

      {inviteUrl ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-[12px] border border-[#d7e3ff] bg-[#f3f7ff] px-4 py-3">
          <code className="min-w-0 flex-1 break-all text-[12.5px] text-gitter-ink-soft">
            {inviteUrl}
          </code>
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(inviteUrl);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            }}
            className="h-9 shrink-0 rounded-lg border border-[#dbe1ea] bg-white px-3 text-sm hover:bg-[#f1f5f9]"
          >
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      ) : null}

      {message ? <p className="mb-0 mt-3 text-[13px] text-gitter-muted-2">{message}</p> : null}

      <div className="mt-5 border-t border-gitter-line-soft pt-4">
        {rows.length === 0 ? (
          <p className="m-0 text-[13.5px] text-gitter-muted">No pilot testers invited yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {rows.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#eef1f6] px-3 py-2.5"
              >
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-medium">{row.email}</div>
                  <div className="mt-0.5 text-[12px] text-gitter-muted">
                    {row.opened ? "Opened / started" : "Not started yet"}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void copyPath(row.invitePath)}
                    className="h-8 rounded-lg border border-[#dbe1ea] bg-white px-2.5 text-[12.5px] hover:bg-[#f1f5f9]"
                  >
                    Copy link
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void revoke(row)}
                    className="h-8 rounded-lg border border-[#f0c6c2] bg-white px-2.5 text-[12.5px] text-gitter-danger hover:bg-gitter-danger-soft"
                  >
                    Revoke
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
