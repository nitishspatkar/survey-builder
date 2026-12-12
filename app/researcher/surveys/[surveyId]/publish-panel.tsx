"use client";

import Link from "next/link";
import type { Dispatch, SetStateAction } from "react";
import type { SurveyStatus } from "@/lib/survey/catalog";
import type { SurveySettings } from "@/lib/survey/settings";
import { SurveyCollaboratorsPanel } from "./survey-collaborators-panel";
import { SurveyPilotInvitesPanel } from "./survey-pilot-invites-panel";

type PublishPanelProps = {
  surveyId: string;
  status: SurveyStatus;
  publishBannerClass: string;
  publishTextClass: string;
  publishHeadline: string;
  publishSub: string;
  assertReadyToCollect: (next: SurveyStatus) => boolean;
  saveSurvey: (override?: { status?: SurveyStatus }) => Promise<void> | void;
  publicSlug: string;
  setPublicSlug: Dispatch<SetStateAction<string>>;
  suggestedSlug: string;
  normalizedSlugInput: string;
  slugProblem: string | null;
  slugDirty: boolean;
  olderLinks: string[];
  staffTestPath: string;
  publicPath: string;
  copied: boolean;
  setCopied: Dispatch<SetStateAction<boolean>>;
  settings: SurveySettings;
  setSettings: Dispatch<SetStateAction<SurveySettings>>;
};

export function PublishPanel({
  surveyId,
  status,
  publishBannerClass,
  publishTextClass,
  publishHeadline,
  publishSub,
  assertReadyToCollect,
  saveSurvey,
  publicSlug,
  setPublicSlug,
  suggestedSlug,
  normalizedSlugInput,
  slugProblem,
  slugDirty,
  olderLinks,
  staffTestPath,
  publicPath,
  copied,
  setCopied,
  settings,
  setSettings,
}: PublishPanelProps) {
  const initialSurvey = { id: surveyId };
  return (
        <div className="flex-1 overflow-auto bg-gitter-canvas px-8 py-12 pb-24">
          <div className="mx-auto flex max-w-[720px] flex-col gap-7">
            <div>
              <h2 className="m-0 text-[22px] font-semibold tracking-[-0.02em]">Publish</h2>
              <p className="mt-1.5 text-[14.5px] text-gitter-muted">
                Control who can respond and when.
              </p>
            </div>

            <div
              className={`flex flex-wrap items-center justify-between gap-4 rounded-[14px] px-6 py-[22px] ${publishBannerClass}`}
            >
              <div>
                <div className={`text-[17px] font-semibold ${publishTextClass}`}>
                  {publishHeadline}
                </div>
                <div className={`mt-1 text-sm leading-5 ${publishTextClass}`}>{publishSub}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                {status === "draft" ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        if (!assertReadyToCollect("pilot")) return;
                        void saveSurvey({ status: "pilot" });
                      }}
                      className="h-[42px] rounded-[10px] bg-gitter-blue px-5 text-[14.5px] font-medium text-white hover:bg-gitter-blue-hover"
                    >
                      Start pilot
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!assertReadyToCollect("open")) return;
                        void saveSurvey({ status: "open" });
                      }}
                      className="h-[42px] rounded-[10px] bg-gitter-ink px-5 text-[14.5px] font-medium text-white"
                    >
                      Publish live
                    </button>
                  </>
                ) : null}
                {status === "pilot" ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        if (!assertReadyToCollect("open")) return;
                        void saveSurvey({ status: "open" });
                      }}
                      className="h-[42px] rounded-[10px] bg-gitter-ink px-5 text-[14.5px] font-medium text-white"
                    >
                      Promote to published
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void saveSurvey({ status: "closed" });
                      }}
                      className="h-[42px] rounded-[10px] border border-[#dbe1ea] bg-white px-5 text-[14.5px] font-medium text-gitter-ink-soft hover:bg-[#f1f5f9]"
                    >
                      End pilot
                    </button>
                  </>
                ) : null}
                {status === "open" ? (
                  <button
                    type="button"
                    onClick={() => {
                      void saveSurvey({ status: "closed" });
                    }}
                    className="h-[42px] rounded-[10px] bg-gitter-ink px-5 text-[14.5px] font-medium text-white"
                  >
                    Close survey
                  </button>
                ) : null}
                {status === "closed" ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        if (!assertReadyToCollect("pilot")) return;
                        void saveSurvey({ status: "pilot" });
                      }}
                      className="h-[42px] rounded-[10px] bg-gitter-blue px-5 text-[14.5px] font-medium text-white hover:bg-gitter-blue-hover"
                    >
                      Restart as pilot
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!assertReadyToCollect("open")) return;
                        void saveSurvey({ status: "open" });
                      }}
                      className="h-[42px] rounded-[10px] bg-gitter-ink px-5 text-[14.5px] font-medium text-white"
                    >
                      Reopen live
                    </button>
                  </>
                ) : null}
              </div>
            </div>

            <div className="rounded-[14px] border border-gitter-line bg-white p-6">
              <div className="text-[15px] font-semibold">Link name</div>
              <p className="mt-1.5 text-[13px] text-gitter-muted">
                One short path is used for invite links, staff tests, and the live public link.
              </p>
              <div className="mt-4">
                <label className="flex flex-col gap-1.5 text-[13.5px] font-medium">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[13px] font-normal text-gitter-muted">
                      /s/
                    </span>
                    <input
                      value={publicSlug}
                      onChange={(event) => setPublicSlug(event.target.value)}
                      placeholder={suggestedSlug}
                      spellCheck={false}
                      autoCapitalize="none"
                      className={`h-[42px] min-w-[200px] flex-1 rounded-[10px] border px-3 font-mono text-[13.5px] font-normal outline-none focus:border-gitter-blue ${
                        slugProblem ? "border-gitter-danger" : "border-gitter-line-strong"
                      }`}
                    />
                    {normalizedSlugInput !== suggestedSlug ? (
                      <button
                        type="button"
                        onClick={() => setPublicSlug(suggestedSlug)}
                        className="h-[42px] rounded-[10px] border border-[#dbe1ea] bg-white px-3.5 text-sm font-normal hover:bg-[#f1f5f9]"
                      >
                        Use “{suggestedSlug}”
                      </button>
                    ) : null}
                  </div>
                </label>
                {slugProblem ? (
                  <p className="mb-0 mt-2 text-[13px] text-gitter-danger">{slugProblem}</p>
                ) : slugDirty ? (
                  <p className="mb-0 mt-2 text-[13px] text-gitter-warn">
                    Not saved yet. Save the survey to switch to{" "}
                    <span className="font-mono">
                      /s/{normalizedSlugInput || initialSurvey.id}
                    </span>
                    .
                  </p>
                ) : (
                  <p className="mb-0 mt-2 text-[13px] text-gitter-muted">
                    Short and readable, lowercase letters, numbers and hyphens. Links you have
                    already shared keep working and redirect here.
                  </p>
                )}
                {olderLinks.length > 0 ? (
                  <div className="mt-3 text-[12.5px] text-gitter-muted">
                    Older links that still work:{" "}
                    {olderLinks.map((ref, index) => (
                      <span key={ref}>
                        {index > 0 ? ", " : ""}
                        <span className="font-mono">/s/{ref}</span>
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>

            <SurveyCollaboratorsPanel surveyId={initialSurvey.id} />

            <div className="rounded-[14px] border border-gitter-line bg-white p-6">
              <div className="text-[15px] font-semibold">Pilot</div>
              <p className="mt-1.5 text-[13.5px] leading-5 text-gitter-muted">
                Invite-only. Testers use their personal links. Admin and collaborators test on
                the real survey page with saved progress.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <div className="flex h-[42px] min-w-[220px] flex-1 items-center rounded-[10px] border border-[#e2e8f0] bg-gitter-canvas px-3 font-mono text-[13.5px] text-gitter-ink-soft">
                  {staffTestPath}
                </div>
                <Link
                  href={staffTestPath}
                  className="inline-flex h-[42px] items-center rounded-[10px] border border-[#dbe1ea] bg-white px-[18px] text-sm text-gitter-ink no-underline hover:bg-[#f1f5f9]"
                >
                  Open staff test
                </Link>
              </div>
              <div className="mt-5">
                <SurveyPilotInvitesPanel
                  surveyId={initialSurvey.id}
                  surveyStatus={status}
                />
              </div>
            </div>

            <div className="rounded-[14px] border border-gitter-line bg-white p-6">
              <div className="text-[15px] font-semibold">Live survey</div>
              <p className="mt-1.5 text-[13.5px] leading-5 text-gitter-muted">
                After publish, this public link can be shared widely. Dates and password apply
                to the live study only.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <div className="flex h-[42px] min-w-[220px] flex-1 items-center rounded-[10px] border border-[#e2e8f0] bg-gitter-canvas px-3 font-mono text-[13.5px] text-gitter-ink-soft">
                  {publicPath}
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(
                      `${window.location.origin}${publicPath}`,
                    );
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                  disabled={status !== "open"}
                  className="h-[42px] rounded-[10px] border border-[#dbe1ea] bg-white px-[18px] text-sm hover:bg-[#f1f5f9] disabled:opacity-40"
                >
                  {copied ? "Copied" : "Copy link"}
                </button>
                {status === "open" ? (
                  <Link
                    href={publicPath}
                    className="inline-flex h-[42px] items-center rounded-[10px] border border-[#dbe1ea] bg-white px-[18px] text-sm text-gitter-ink no-underline hover:bg-[#f1f5f9]"
                  >
                    Open as participant
                  </Link>
                ) : null}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link
                  href={staffTestPath}
                  className="inline-flex h-[42px] items-center rounded-[10px] border border-[#dbe1ea] bg-white px-[18px] text-sm text-gitter-ink no-underline hover:bg-[#f1f5f9]"
                >
                  Open staff test
                </Link>
              </div>
              <p className="mt-3 text-[13px] text-gitter-muted">
                {status === "open"
                  ? "Anyone with the link can respond while published. The same browser is asked not to submit twice."
                  : "The public link stays closed until the survey is published."}
              </p>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-[13.5px] font-medium">
                  Opens
                  <input
                    type="date"
                    value={settings.openDate}
                    onChange={(event) =>
                      setSettings((prev) => ({ ...prev, openDate: event.target.value }))
                    }
                    className="h-[42px] rounded-[10px] border border-gitter-line-strong px-3 text-[14.5px]"
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-[13.5px] font-medium">
                  Closes
                  <input
                    type="date"
                    value={settings.closeDate}
                    onChange={(event) =>
                      setSettings((prev) => ({ ...prev, closeDate: event.target.value }))
                    }
                    className="h-[42px] rounded-[10px] border border-gitter-line-strong px-3 text-[14.5px]"
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-[13.5px] font-medium sm:col-span-2">
                  Password <span className="font-normal text-[#94a3b8]">(optional)</span>
                  <input
                    type="text"
                    placeholder="No password"
                    value={settings.accessPassword}
                    onChange={(event) =>
                      setSettings((prev) => ({ ...prev, accessPassword: event.target.value }))
                    }
                    className="h-[42px] rounded-[10px] border border-gitter-line-strong px-3 text-[14.5px]"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
  );
}
