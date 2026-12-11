"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type InviteAcceptFormProps = {
  token: string;
};

export function InviteAcceptForm({ token }: InviteAcceptFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [surveyTitles, setSurveyTitles] = useState<string[]>([]);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`/api/researcher/invite/${encodeURIComponent(token)}`);
        const payload = (await response.json()) as {
          ok?: boolean;
          message?: string;
          email?: string;
          displayName?: string;
          expired?: boolean;
          surveys?: Array<{ title: string }>;
        };
        if (cancelled) return;
        if (!response.ok || !payload.ok) {
          setMessage(payload.message ?? "Invite not found.");
          setLoading(false);
          return;
        }
        setEmail(payload.email ?? "");
        setDisplayName(payload.displayName ?? "");
        setSurveyTitles((payload.surveys ?? []).map((survey) => survey.title));
        setExpired(Boolean(payload.expired));
        if (payload.expired) {
          setMessage("This invite link has expired. Ask the survey owner for a new one.");
        }
      } catch {
        if (!cancelled) {
          setMessage("Could not load invite.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password !== confirm) {
      setMessage("Passwords do not match.");
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/researcher/invite/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password, displayName }),
      });
      const payload = (await response.json()) as { ok?: boolean; message?: string };
      if (!response.ok || !payload.ok) {
        setMessage(payload.message ?? "Could not set password.");
        return;
      }
      router.push("/researcher/login?next=/researcher/dashboard");
      router.refresh();
    } catch {
      setMessage("Could not set password.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <p className="mt-6 text-sm text-gitter-muted">Loading invite…</p>;
  }

  if (!email || expired) {
    return (
      <div className="mt-6 flex flex-col gap-3">
        <p className="m-0 text-sm text-gitter-danger">{message ?? "Invite not available."}</p>
        <Link href="/researcher/login" className="text-sm text-gitter-blue no-underline hover:underline">
          Go to login
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="mt-6 flex flex-col gap-4">
      <div className="rounded-[12px] bg-[#f3f7ff] px-4 py-3 text-[13.5px] text-gitter-blue-hover">
        <div className="font-medium">{email}</div>
        {surveyTitles.length > 0 ? (
          <div className="mt-1 text-gitter-muted-2">
            Survey{surveyTitles.length === 1 ? "" : "s"}: {surveyTitles.join(", ")}
          </div>
        ) : null}
      </div>
      <label className="flex flex-col gap-1.5 text-[13.5px] font-medium">
        Display name
        <input
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          className="h-11 rounded-[10px] border border-gitter-line-strong px-3 text-[15px] font-normal outline-none focus:border-gitter-blue"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-[13.5px] font-medium">
        Password
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          minLength={8}
          required
          className="h-11 rounded-[10px] border border-gitter-line-strong px-3 text-[15px] font-normal outline-none focus:border-gitter-blue"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-[13.5px] font-medium">
        Confirm password
        <input
          type="password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          minLength={8}
          required
          className="h-11 rounded-[10px] border border-gitter-line-strong px-3 text-[15px] font-normal outline-none focus:border-gitter-blue"
        />
      </label>
      {message ? <p className="m-0 text-sm text-gitter-danger">{message}</p> : null}
      <button
        type="submit"
        disabled={busy}
        className="h-11 rounded-[10px] bg-gitter-blue text-[15px] font-medium text-white hover:bg-gitter-blue-hover disabled:opacity-60"
      >
        {busy ? "Saving…" : "Set password and continue"}
      </button>
      <p className="m-0 text-[12.5px] text-gitter-muted">
        After this you can sign in at the researcher login with your email and password.
      </p>
    </form>
  );
}
