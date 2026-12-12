"use client";

import { useActionState } from "react";
import {
  type LoginActionState,
  loginResearcher,
} from "@/app/researcher/login/actions";

export function LoginForm({
  nextPath,
  fillDemoCredentials = false,
}: {
  nextPath?: string;
  fillDemoCredentials?: boolean;
}) {
  const initialLoginActionState: LoginActionState = { error: null };

  const [state, formAction, isPending] = useActionState(
    loginResearcher,
    initialLoginActionState,
  );

  return (
    <form action={formAction} className="flex w-full max-w-[400px] flex-col gap-5">
      {nextPath ? <input type="hidden" name="next" value={nextPath} /> : null}
      <label className="flex flex-col gap-1.5 text-sm font-medium text-gitter-ink">
        Email
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={fillDemoCredentials ? "admin@example.org" : undefined}
          className="h-11 rounded-[10px] border border-gitter-line-strong bg-white px-3 text-[15px] outline-none focus:border-gitter-blue focus:outline focus:outline-2 focus:outline-gitter-blue-ring"
        />
      </label>

      <label className="flex flex-col gap-1.5 text-sm font-medium text-gitter-ink">
        Password
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          defaultValue={fillDemoCredentials ? "admin12345" : undefined}
          className="h-11 rounded-[10px] border border-gitter-line-strong bg-white px-3 text-[15px] outline-none focus:border-gitter-blue focus:outline focus:outline-2 focus:outline-gitter-blue-ring"
        />
      </label>

      {state.error ? (
        <div className="rounded-lg bg-gitter-danger-soft px-3 py-2.5 text-sm text-gitter-danger">
          {state.error}
        </div>
      ) : null}

      <button
        type="submit"
        disabled={isPending}
        className="h-11 rounded-[10px] bg-gitter-blue text-[15px] font-medium text-white transition hover:bg-gitter-blue-hover disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isPending ? "Signing in..." : "Sign in"}
      </button>

      <p className="m-0 text-[13px] text-gitter-muted">
        Participants never need an account. They use the public survey link.
      </p>
    </form>
  );
}
