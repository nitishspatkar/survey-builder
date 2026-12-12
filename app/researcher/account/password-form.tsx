"use client";

import { useState } from "react";

export function PasswordForm() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (newPassword !== confirm) {
      setSaved(false);
      setMessage("Passwords do not match.");
      return;
    }
    setBusy(true);
    setMessage(null);
    setSaved(false);
    try {
      const response = await fetch("/api/researcher/password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const payload = (await response.json()) as { ok?: boolean; message?: string };
      if (!response.ok || !payload.ok) {
        setMessage(payload.message ?? "Could not change the password.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirm("");
      setSaved(true);
      setMessage("Password updated. Use the new password the next time you sign in.");
    } catch {
      setMessage("Could not change the password.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex w-full max-w-[420px] flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-sm font-medium text-gitter-ink">
        Current password
        <input
          type="password"
          autoComplete="current-password"
          required
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          className="h-11 rounded-[10px] border border-gitter-line-strong bg-white px-3 text-[15px] outline-none focus:border-gitter-blue"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium text-gitter-ink">
        New password
        <input
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          className="h-11 rounded-[10px] border border-gitter-line-strong bg-white px-3 text-[15px] outline-none focus:border-gitter-blue"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium text-gitter-ink">
        Confirm new password
        <input
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          className="h-11 rounded-[10px] border border-gitter-line-strong bg-white px-3 text-[15px] outline-none focus:border-gitter-blue"
        />
      </label>
      {message ? (
        <p
          className={`m-0 rounded-lg px-3 py-2.5 text-sm ${
            saved ? "bg-gitter-ok-soft text-[#0f8a5f]" : "bg-gitter-danger-soft text-gitter-danger"
          }`}
        >
          {message}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={busy}
        className="h-11 rounded-[10px] bg-gitter-blue text-[15px] font-medium text-white hover:bg-gitter-blue-hover disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? "Saving..." : "Change password"}
      </button>
    </form>
  );
}
