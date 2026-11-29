"use client";

import { useActionState } from "react";
import {
  type LoginActionState,
  loginResearcher,
} from "@/app/researcher/login/actions";

export function LoginForm() {
  const initialLoginActionState: LoginActionState = { error: null };

  const [state, formAction, isPending] = useActionState(
    loginResearcher,
    initialLoginActionState,
  );

  return (
    <form action={formAction} className="flex w-full max-w-[400px] flex-col gap-5">
      <label className="flex flex-col gap-1.5 text-sm font-medium text-trellis-ink">
        Email
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue="admin@example.org"
          className="h-11 rounded-[10px] border border-trellis-line-strong bg-white px-3 text-[15px] outline-none focus:border-trellis-blue focus:outline focus:outline-2 focus:outline-trellis-blue-ring"
        />
      </label>

      <label className="flex flex-col gap-1.5 text-sm font-medium text-trellis-ink">
        Password
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          defaultValue="admin12345"
          className="h-11 rounded-[10px] border border-trellis-line-strong bg-white px-3 text-[15px] outline-none focus:border-trellis-blue focus:outline focus:outline-2 focus:outline-trellis-blue-ring"
        />
      </label>

      {state.error ? (
        <div className="rounded-lg bg-trellis-danger-soft px-3 py-2.5 text-sm text-trellis-danger">
          {state.error}
        </div>
      ) : null}

      <button
        type="submit"
        disabled={isPending}
        className="h-11 rounded-[10px] bg-trellis-blue text-[15px] font-medium text-white transition hover:bg-trellis-blue-hover disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isPending ? "Signing in..." : "Sign in"}
      </button>

      <p className="m-0 text-[13px] text-trellis-muted">
        Participants never need an account. They use the public survey link.
      </p>
    </form>
  );
}
