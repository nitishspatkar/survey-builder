"use client";

import { useCallback, useEffect, useState } from "react";

type CollaboratorRow = {
  email: string;
  displayName: string;
  invitePending?: boolean;
};

type SurveyCollaboratorsPanelProps = {
  surveyId: string;
};

export function SurveyCollaboratorsPanel({ surveyId }: SurveyCollaboratorsPanelProps) {
  const [rows, setRows] = useState<CollaboratorRow[]>([]);
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`/api/surveys/${surveyId}/collaborators`);
      const payload = (await response.json()) as {
        ok?: boolean;
        collaborators?: CollaboratorRow[];
      };
      if (response.ok && payload.ok && payload.collaborators) {
        setRows(payload.collaborators);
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
      const response = await fetch(`/api/surveys/${surveyId}/collaborators`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, displayName: displayName || undefined }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        message?: string;
        invitePath?: string | null;
        alreadyActive?: boolean;
      };
      if (!response.ok || !payload.ok) {
        setMessage(payload.message ?? "Invite failed.");
        return;
      }
      if (payload.alreadyActive) {
        setMessage("Collaborator already has an account and now has access to this survey.");
      } else if (payload.invitePath) {
        const url = `${window.location.origin}${payload.invitePath}`;
        setInviteUrl(url);
        setMessage("Invite created. Copy the link and send it to them.");
      }
      setEmail("");
      setDisplayName("");
      await refresh();
    } catch {
      setMessage("Invite failed.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (targetEmail: string) => {
    if (!window.confirm(`Remove ${targetEmail} from this survey?`)) {
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/surveys/${surveyId}/collaborators?email=${encodeURIComponent(targetEmail)}`,
        { method: "DELETE" },
      );
      const payload = (await response.json()) as { ok?: boolean; message?: string };
      if (!response.ok || !payload.ok) {
        setMessage(payload.message ?? "Remove failed.");
        return;
      }
      await refresh();
    } catch {
      setMessage("Remove failed.");
    } finally {
      setBusy(false);
    }
  };

  const reinvite = async (targetEmail: string, name: string) => {
    setBusy(true);
    setMessage(null);
    setInviteUrl(null);
    try {
      const response = await fetch(`/api/surveys/${surveyId}/collaborators`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: targetEmail, displayName: name }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        message?: string;
        invitePath?: string | null;
        alreadyActive?: boolean;
      };
      if (!response.ok || !payload.ok) {
        setMessage(payload.message ?? "Could not refresh invite.");
        return;
      }
      if (payload.invitePath) {
        setInviteUrl(`${window.location.origin}${payload.invitePath}`);
        setMessage("New invite link ready — copy and send it.");
      } else {
        setMessage("Collaborator is already active.");
      }
      await refresh();
    } catch {
      setMessage("Could not refresh invite.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-[14px] border border-gitter-line bg-white p-6">
      <div className="text-[15px] font-semibold">Collaborators</div>
      <p className="mt-1.5 text-[13.5px] leading-5 text-gitter-muted">
        Invite people to this survey by email. They choose their own password via a copyable invite
        link, then can edit, publish, and manage responses — the same as you.
      </p>

      <form onSubmit={(event) => void invite(event)} className="mt-5 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">
          Email
          <input
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="h-10 rounded-[10px] border border-gitter-line-strong px-3 text-[14px] font-normal outline-none focus:border-gitter-blue"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">
          Name (optional)
          <input
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            className="h-10 rounded-[10px] border border-gitter-line-strong px-3 text-[14px] font-normal outline-none focus:border-gitter-blue"
          />
        </label>
        <div className="flex items-end">
          <button
            type="submit"
            disabled={busy}
            className="h-10 rounded-[10px] bg-gitter-blue px-4 text-sm font-medium text-white hover:bg-gitter-blue-hover disabled:opacity-60"
          >
            {busy ? "Working…" : "Invite"}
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
            {copied ? "Copied" : "Copy invite link"}
          </button>
        </div>
      ) : null}

      {message ? <p className="mb-0 mt-3 text-[13px] text-gitter-muted-2">{message}</p> : null}

      <div className="mt-5 border-t border-gitter-line-soft pt-4">
        {rows.length === 0 ? (
          <p className="m-0 text-[13.5px] text-gitter-muted">No collaborators on this survey yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {rows.map((row) => (
              <li
                key={row.email}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#eef1f6] px-3 py-2.5"
              >
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-medium">{row.displayName}</div>
                  <div className="truncate text-[12.5px] text-gitter-muted">{row.email}</div>
                  {row.invitePending ? (
                    <div className="mt-0.5 text-[12px] text-gitter-warn">Pending — needs invite link</div>
                  ) : (
                    <div className="mt-0.5 text-[12px] text-gitter-ok">Active · full access</div>
                  )}
                </div>
                <div className="flex gap-1.5">
                  {row.invitePending ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void reinvite(row.email, row.displayName)}
                      className="h-8 rounded-lg border border-[#dbe1ea] bg-white px-2.5 text-[12.5px] hover:bg-[#f1f5f9]"
                    >
                      Copy new link
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void remove(row.email)}
                    className="h-8 rounded-lg border border-[#f0c6c2] bg-white px-2.5 text-[12.5px] text-gitter-danger hover:bg-gitter-danger-soft"
                  >
                    Remove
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
