"use client";

import { useMemo, useState, type FormEvent } from "react";

type Collaborator = {
  email: string;
  displayName: string;
  assignedSurveyIds: string[];
};

type SurveyOption = {
  id: string;
  title: string;
};

type CollaboratorManagerProps = {
  initialCollaborators: Collaborator[];
  surveys: SurveyOption[];
};

export function CollaboratorManager({
  initialCollaborators,
  surveys,
}: CollaboratorManagerProps) {
  const [collaborators, setCollaborators] = useState(initialCollaborators);
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [assignedSurveyIds, setAssignedSurveyIds] = useState<string[]>([]);
  const [editingEmail, setEditingEmail] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const surveyTitleById = useMemo(
    () => new Map(surveys.map((survey) => [survey.id, survey.title])),
    [surveys],
  );

  const resetForm = () => {
    setEmail("");
    setDisplayName("");
    setPassword("");
    setAssignedSurveyIds([]);
    setEditingEmail(null);
  };

  const toggleSurvey = (surveyId: string) => {
    setAssignedSurveyIds((prev) =>
      prev.includes(surveyId)
        ? prev.filter((id) => id !== surveyId)
        : [...prev, surveyId],
    );
  };

  const startEdit = (collaborator: Collaborator) => {
    setEditingEmail(collaborator.email);
    setEmail(collaborator.email);
    setDisplayName(collaborator.displayName);
    setPassword("");
    setAssignedSurveyIds(collaborator.assignedSurveyIds);
    setMessage(null);
  };

  const saveCollaborator = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/collaborators", {
        method: editingEmail ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email,
          displayName,
          password: password || undefined,
          assignedSurveyIds,
        }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        message?: string;
        collaborator?: Collaborator;
      };
      if (!response.ok || !payload.ok || !payload.collaborator) {
        setMessage(payload.message ?? "Save failed.");
        return;
      }

      setCollaborators((prev) => {
        const without = prev.filter((item) => item.email !== payload.collaborator!.email);
        return [...without, payload.collaborator!].sort((a, b) =>
          a.email.localeCompare(b.email),
        );
      });
      setMessage(editingEmail ? "Collaborator updated." : "Collaborator created.");
      resetForm();
    } catch {
      setMessage("Save failed due to a network/server error.");
    } finally {
      setBusy(false);
    }
  };

  const deleteCollaborator = async (targetEmail: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/collaborators?email=${encodeURIComponent(targetEmail)}`,
        { method: "DELETE" },
      );
      const payload = (await response.json()) as { ok?: boolean; message?: string };
      if (!response.ok || !payload.ok) {
        setMessage(payload.message ?? "Delete failed.");
        return;
      }
      setCollaborators((prev) => prev.filter((item) => item.email !== targetEmail));
      if (editingEmail === targetEmail) {
        resetForm();
      }
      setMessage("Collaborator removed.");
    } catch {
      setMessage("Delete failed due to a network/server error.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-zinc-900">
          {editingEmail ? "Edit collaborator" : "Add collaborator"}
        </h2>
        <form onSubmit={saveCollaborator} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-medium text-zinc-600">
              Email
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                disabled={Boolean(editingEmail)}
                className="mt-1 h-10 w-full rounded-lg border border-zinc-300 px-3 text-sm disabled:bg-zinc-50"
              />
            </label>
            <label className="text-xs font-medium text-zinc-600">
              Display name
              <input
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                required
                className="mt-1 h-10 w-full rounded-lg border border-zinc-300 px-3 text-sm"
              />
            </label>
          </div>
          <label className="block text-xs font-medium text-zinc-600">
            {editingEmail ? "New password (optional)" : "Password"}
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required={!editingEmail}
              minLength={8}
              className="mt-1 h-10 w-full rounded-lg border border-zinc-300 px-3 text-sm"
            />
          </label>

          <div>
            <p className="text-xs font-medium text-zinc-600">Assigned surveys</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {surveys.map((survey) => (
                <label
                  key={survey.id}
                  className="inline-flex items-center gap-2 text-sm text-zinc-700"
                >
                  <input
                    type="checkbox"
                    checked={assignedSurveyIds.includes(survey.id)}
                    onChange={() => toggleSurvey(survey.id)}
                  />
                  {survey.title} ({survey.id})
                </label>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={busy}
              className="h-10 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white disabled:opacity-50"
            >
              {busy ? "Saving..." : editingEmail ? "Update collaborator" : "Add collaborator"}
            </button>
            {editingEmail ? (
              <button
                type="button"
                onClick={resetForm}
                className="h-10 rounded-lg border border-zinc-300 px-4 text-sm"
              >
                Cancel
              </button>
            ) : null}
          </div>
        </form>
        {message ? <p className="mt-3 text-sm text-zinc-700">{message}</p> : null}
      </section>

      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-zinc-900">Collaborators</h2>
        {collaborators.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-600">No collaborators yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-zinc-100 rounded-xl border border-zinc-200">
            {collaborators.map((collaborator) => (
              <li
                key={collaborator.email}
                className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"
              >
                <div>
                  <p className="text-sm font-medium text-zinc-900">
                    {collaborator.displayName}
                  </p>
                  <p className="text-xs text-zinc-500">{collaborator.email}</p>
                  <p className="mt-1 text-xs text-zinc-600">
                    {collaborator.assignedSurveyIds.length === 0
                      ? "No survey assignments"
                      : collaborator.assignedSurveyIds
                          .map((id) => surveyTitleById.get(id) ?? id)
                          .join(", ")}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => startEdit(collaborator)}
                    className="rounded border border-zinc-300 px-2 py-1 text-xs"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteCollaborator(collaborator.email)}
                    disabled={busy}
                    className="rounded border border-red-300 px-2 py-1 text-xs text-red-700 disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
