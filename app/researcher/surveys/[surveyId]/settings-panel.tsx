"use client";

import type { Dispatch, SetStateAction } from "react";
import {
  DEFAULT_GDPR_NOTICE,
  SURVEY_CONTACTS_MAX,
  surveyContactIssues,
  type SurveySettings,
} from "@/lib/survey/settings";

type SettingsPanelProps = {
  surveyId: string;
  settings: SurveySettings;
  setSettings: Dispatch<SetStateAction<SurveySettings>>;
  contactSaveAttempted: boolean;
  saving: boolean;
  saveSurvey: () => Promise<void> | void;
  setMessage: Dispatch<SetStateAction<string | null>>;
};

export function SettingsPanel({
  surveyId,
  settings,
  setSettings,
  contactSaveAttempted,
  saving,
  saveSurvey,
  setMessage,
}: SettingsPanelProps) {
  const initialSurvey = { id: surveyId };
  return (
        <div className="flex-1 overflow-auto bg-gitter-canvas px-8 py-12 pb-24">
          <div className="mx-auto flex max-w-[720px] flex-col gap-8">
            <div>
              <h2 className="m-0 text-[22px] font-semibold tracking-[-0.02em]">Survey settings</h2>
              <p className="mt-1.5 text-[14.5px] text-gitter-muted">
                Put participant-facing information in the matching block. The GDPR notice
                starts with the default text and can be edited for this survey.
              </p>
            </div>

            <div>
              <div className="text-[15px] font-semibold">Presentation</div>
              <p className="mt-1.5 mb-0 text-[13.5px] leading-5 text-gitter-muted">
                Participants take the survey one section at a time. The progress bar stays
                at the top and shows the current section plus how many questions it has.
              </p>
            </div>

            <div className="flex flex-col gap-4 rounded-[14px] border border-gitter-line bg-white p-6">
              <div>
                <div className="text-[15px] font-semibold">Branding</div>
                <p className="mt-1 mb-0 text-[13.5px] leading-5 text-gitter-muted">
                  Institution logos and a single accent color for participants. Gitter stays
                  as a small “Powered by” mark.
                </p>
              </div>

              <div className="flex flex-col gap-3">
                <div className="text-[13px] font-medium text-gitter-muted-2">
                  Logos ({settings.branding.logos.length}/4)
                </div>
                {settings.branding.logos.length > 0 ? (
                  <ul className="m-0 flex list-none flex-col gap-2 p-0">
                    {settings.branding.logos.map((logo, index) => (
                      <li
                        key={logo.fileId}
                        className="flex flex-wrap items-center gap-3 rounded-[12px] border border-[#e8edf4] bg-[#f8fafc] px-3 py-2.5"
                      >
                        <img
                          src={`/api/surveys/${initialSurvey.id}/branding/logo/${logo.fileId}`}
                          alt=""
                          className="h-9 w-auto max-w-[96px] object-contain"
                        />
                        <input
                          type="text"
                          value={logo.alt ?? ""}
                          placeholder="Alt text (e.g. University name)"
                          onChange={(event) =>
                            setSettings((prev) => ({
                              ...prev,
                              branding: {
                                ...prev.branding,
                                logos: prev.branding.logos.map((item, itemIndex) =>
                                  itemIndex === index
                                    ? {
                                        ...item,
                                        alt: event.target.value || undefined,
                                      }
                                    : item,
                                ),
                              },
                            }))
                          }
                          className="min-w-[160px] flex-1 rounded-lg border border-gitter-line-strong bg-white px-2.5 py-1.5 text-[13px] outline-none focus:border-gitter-blue"
                        />
                        <div className="flex gap-1">
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() =>
                              setSettings((prev) => {
                                const logos = [...prev.branding.logos];
                                const swap = logos[index - 1]!;
                                logos[index - 1] = logos[index]!;
                                logos[index] = swap;
                                return {
                                  ...prev,
                                  branding: { ...prev.branding, logos },
                                };
                              })
                            }
                            className="h-8 rounded-lg px-2 text-[12.5px] text-gitter-muted hover:bg-white disabled:opacity-40"
                          >
                            Up
                          </button>
                          <button
                            type="button"
                            disabled={index >= settings.branding.logos.length - 1}
                            onClick={() =>
                              setSettings((prev) => {
                                const logos = [...prev.branding.logos];
                                const swap = logos[index + 1]!;
                                logos[index + 1] = logos[index]!;
                                logos[index] = swap;
                                return {
                                  ...prev,
                                  branding: { ...prev.branding, logos },
                                };
                              })
                            }
                            className="h-8 rounded-lg px-2 text-[12.5px] text-gitter-muted hover:bg-white disabled:opacity-40"
                          >
                            Down
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSettings((prev) => ({
                                ...prev,
                                branding: {
                                  ...prev.branding,
                                  logos: prev.branding.logos.filter(
                                    (_, itemIndex) => itemIndex !== index,
                                  ),
                                },
                              }))
                            }
                            className="h-8 rounded-lg px-2 text-[12.5px] text-[#b4281f] hover:bg-white"
                          >
                            Remove
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="m-0 text-[13.5px] text-gitter-muted">
                    No logos yet. Add partner university marks for joint studies.
                  </p>
                )}
                {settings.branding.logos.length < 4 ? (
                  <label className="inline-flex h-10 w-fit cursor-pointer items-center rounded-[10px] border border-dashed border-[#9fb4e8] bg-gitter-blue-soft/40 px-3.5 text-[13.5px] font-medium text-gitter-blue-hover hover:bg-gitter-blue-soft">
                    + Upload logo
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/gif,image/webp"
                      className="sr-only"
                      onChange={async (event) => {
                        const file = event.target.files?.[0];
                        event.target.value = "";
                        if (!file) return;
                        const body = new FormData();
                        body.append("file", file);
                        try {
                          const response = await fetch(
                            `/api/surveys/${initialSurvey.id}/branding/logo`,
                            { method: "POST", body },
                          );
                          const payload = (await response.json()) as {
                            ok?: boolean;
                            message?: string;
                            logo?: {
                              fileId: string;
                              originalName: string;
                              mimeType: string;
                            };
                          };
                          if (!response.ok || !payload.ok || !payload.logo) {
                            setMessage(payload.message || "Logo upload failed.");
                            return;
                          }
                          setSettings((prev) => ({
                            ...prev,
                            branding: {
                              ...prev.branding,
                              logos: [...prev.branding.logos, payload.logo!].slice(0, 4),
                            },
                          }));
                          setMessage("Logo uploaded. Save the survey to publish branding.");
                        } catch {
                          setMessage("Logo upload failed.");
                        }
                      }}
                    />
                  </label>
                ) : null}
              </div>

              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Accent color
                <span className="flex items-center gap-3">
                  <input
                    type="color"
                    value={settings.branding.accentColor}
                    onChange={(event) =>
                      setSettings((prev) => ({
                        ...prev,
                        branding: {
                          ...prev.branding,
                          accentColor: event.target.value,
                        },
                      }))
                    }
                    className="h-10 w-14 cursor-pointer rounded-lg border border-gitter-line-strong bg-white p-1"
                    aria-label="Accent color"
                  />
                  <input
                    type="text"
                    value={settings.branding.accentColor}
                    onChange={(event) =>
                      setSettings((prev) => ({
                        ...prev,
                        branding: {
                          ...prev.branding,
                          accentColor: event.target.value,
                        },
                      }))
                    }
                    className="h-10 w-[120px] rounded-[10px] border border-gitter-line-strong px-3 font-mono text-sm outline-none focus:border-gitter-blue"
                  />
                </span>
              </label>

              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Conducted by
                <input
                  type="text"
                  value={settings.branding.conductedBy}
                  onChange={(event) =>
                    setSettings((prev) => ({
                      ...prev,
                      branding: {
                        ...prev.branding,
                        conductedBy: event.target.value,
                      },
                    }))
                  }
                  placeholder="e.g. A joint study by University of Bern and FHNW"
                  maxLength={240}
                  className="rounded-[10px] border border-gitter-line-strong px-3 py-2.5 text-sm outline-none focus:border-gitter-blue"
                />
              </label>
            </div>

            <div className="flex flex-col gap-[18px] rounded-[14px] border border-gitter-line bg-white p-6">
              <div>
                <div className="text-[15px] font-semibold">Welcome and consent</div>
                <p className="mt-1 mb-0 text-[13.5px] leading-5 text-gitter-muted">
                  Shown on the welcome page above the Start survey button.
                </p>
              </div>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Approximate time required
                <span className="font-normal text-[13px] leading-5 text-gitter-muted">
                  Shown as its own line on the welcome page. Leave blank to hide it.
                </span>
                <input
                  type="text"
                  value={settings.estimatedDuration}
                  onChange={(event) =>
                    setSettings((prev) => ({
                      ...prev,
                      estimatedDuration: event.target.value,
                    }))
                  }
                  placeholder="e.g. Approximately 15 minutes"
                  maxLength={120}
                  className="rounded-[10px] border border-gitter-line-strong px-3 py-2.5 text-sm outline-none focus:border-gitter-blue"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Consent text
                <textarea
                  value={settings.consent}
                  onChange={(event) =>
                    setSettings((prev) => ({ ...prev, consent: event.target.value }))
                  }
                  rows={4}
                  className="rounded-[10px] border border-gitter-line-strong px-3 py-2.5 text-sm leading-6 outline-none focus:border-gitter-blue"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Screen-out message
                <span className="font-normal text-[13px] leading-5 text-gitter-muted">
                  Shown when branching ends the survey before the last question. Leave blank
                  to use the default text. Participants can still go back and change answers.
                </span>
                <textarea
                  value={settings.screenOutMessage}
                  onChange={(event) =>
                    setSettings((prev) => ({
                      ...prev,
                      screenOutMessage: event.target.value,
                    }))
                  }
                  placeholder="Your answers mean you cannot continue with this survey. You can go back and change them, or submit and finish."
                  rows={3}
                  maxLength={600}
                  className="rounded-[10px] border border-gitter-line-strong px-3 py-2.5 text-sm leading-6 outline-none focus:border-gitter-blue"
                />
              </label>
            </div>

            <div className="flex flex-col gap-[18px] rounded-[14px] border border-gitter-line bg-white p-6">
              <div>
                <div className="text-[15px] font-semibold">Data protection</div>
                <p className="mt-1 mb-0 text-[13.5px] leading-5 text-gitter-muted">
                  Participants see this notice under How your data is handled. Keep retention
                  and access wording accurate if you edit it. Study-specific notes can be
                  added below.
                </p>
              </div>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                GDPR notice
                <span className="font-normal text-[13px] leading-5 text-gitter-muted">
                  Default text is filled in. Edit it for this survey, or restore the default.
                </span>
                <textarea
                  value={settings.gdprNotice}
                  onChange={(event) =>
                    setSettings((prev) => ({ ...prev, gdprNotice: event.target.value }))
                  }
                  rows={8}
                  className="rounded-[10px] border border-gitter-line-strong px-3 py-2.5 text-sm leading-6 outline-none focus:border-gitter-blue"
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  setSettings((prev) => ({ ...prev, gdprNotice: DEFAULT_GDPR_NOTICE }))
                }
                className="self-start rounded-[10px] border border-[#dbe1ea] bg-white px-4 py-2 text-sm hover:bg-[#f1f5f9]"
              >
                Restore default
              </button>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Additional privacy notes
                <span className="font-normal text-[13px] leading-5 text-gitter-muted">
                  Optional study-specific details. Leave the saved text as it is unless the
                  study needs extra information.
                </span>
                <textarea
                  value={settings.privacy}
                  onChange={(event) =>
                    setSettings((prev) => ({ ...prev, privacy: event.target.value }))
                  }
                  rows={3}
                  className="rounded-[10px] border border-gitter-line-strong px-3 py-2.5 text-sm leading-6 outline-none focus:border-gitter-blue"
                />
              </label>
            </div>

            <div className="flex flex-col gap-[18px] rounded-[14px] border border-gitter-line bg-white p-6">
              <div>
                <div className="text-[15px] font-semibold">Contact persons</div>
                <p className="mt-1 mb-0 text-[13.5px] leading-5 text-gitter-muted">
                  Names and email addresses shown on the welcome page if participants need to
                  reach the research team.
                </p>
              </div>
              {settings.contacts.length === 0 ? (
                <p className="m-0 rounded-[10px] border border-[#f3d7a1] bg-[#fff8eb] px-3 py-2.5 text-[13.5px] leading-5 text-[#8a5a00]">
                  Add at least one contact person so participants know who to approach.
                </p>
              ) : null}
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {settings.contacts.map((contact, index) => {
                  const nameIssue = contactSaveAttempted
                    ? surveyContactIssues(settings.contacts).find(
                        (issue) => issue.index === index && issue.field === "name",
                      )
                    : undefined;
                  const emailIssue = contactSaveAttempted
                    ? surveyContactIssues(settings.contacts).find(
                        (issue) => issue.index === index && issue.field === "email",
                      )
                    : undefined;
                  return (
                  <li
                    key={`contact-${index}`}
                    className="flex flex-col gap-3 rounded-[12px] border border-[#e8edf4] bg-[#f8fafc] p-3 sm:flex-row sm:items-start"
                  >
                    <label className="flex min-w-0 flex-1 flex-col gap-1 text-[13px] font-medium">
                      Name
                      <input
                        type="text"
                        value={contact.name}
                        onChange={(event) =>
                          setSettings((prev) => ({
                            ...prev,
                            contacts: prev.contacts.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, name: event.target.value }
                                : item,
                            ),
                          }))
                        }
                        className={`rounded-[10px] border bg-white px-3 py-2 text-sm outline-none focus:border-gitter-blue ${
                          nameIssue ? "border-[#c0352b]" : "border-gitter-line-strong"
                        }`}
                      />
                      {nameIssue ? (
                        <span className="font-normal text-[12.5px] text-[#c0352b]">
                          {nameIssue.message}
                        </span>
                      ) : null}
                    </label>
                    <label className="flex min-w-0 flex-1 flex-col gap-1 text-[13px] font-medium">
                      Email
                      <input
                        type="email"
                        value={contact.email}
                        onChange={(event) =>
                          setSettings((prev) => ({
                            ...prev,
                            contacts: prev.contacts.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, email: event.target.value }
                                : item,
                            ),
                          }))
                        }
                        className={`rounded-[10px] border bg-white px-3 py-2 text-sm outline-none focus:border-gitter-blue ${
                          emailIssue ? "border-[#c0352b]" : "border-gitter-line-strong"
                        }`}
                      />
                      {emailIssue ? (
                        <span className="font-normal text-[12.5px] text-[#c0352b]">
                          {emailIssue.message}
                        </span>
                      ) : null}
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((prev) => ({
                          ...prev,
                          contacts: prev.contacts.filter((_, itemIndex) => itemIndex !== index),
                        }))
                      }
                      className="h-10 shrink-0 rounded-[10px] px-3 text-[13px] text-[#b4281f] hover:bg-white sm:mt-6"
                    >
                      Remove
                    </button>
                  </li>
                  );
                })}
              </ul>
              <div className="flex flex-wrap items-center gap-3">
                {settings.contacts.length < SURVEY_CONTACTS_MAX ? (
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        contacts: [...prev.contacts, { name: "", email: "" }],
                      }))
                    }
                    className="inline-flex h-10 w-fit items-center rounded-[10px] border border-dashed border-[#9fb4e8] bg-gitter-blue-soft/40 px-3.5 text-[13.5px] font-medium text-gitter-blue-hover hover:bg-gitter-blue-soft"
                  >
                    + Add contact person
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => void saveSurvey()}
                  disabled={saving}
                  className="inline-flex h-10 items-center rounded-[10px] bg-gitter-blue px-4 text-[13.5px] font-medium text-white hover:bg-gitter-blue-hover disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save contacts"}
                </button>
                <span className="text-[13px] text-gitter-muted">
                  Save to keep these names and emails on the welcome page.
                </span>
              </div>
            </div>

            <div className="rounded-[14px] border border-gitter-line bg-white px-6 py-2">
              <div className="border-b border-[#eef1f6] py-4">
                <div className="text-[15px] font-semibold">Participant experience</div>
                <p className="mt-1 mb-0 text-[13.5px] leading-5 text-gitter-muted">
                  Progress, anonymity, and spam protection for this survey.
                </p>
              </div>
              {(
                [
                  {
                    key: "anonymous" as const,
                    title: "Anonymous responses",
                    desc: "Do not store IP addresses with answers. Optional follow-up details can still identify someone.",
                  },
                  {
                    key: "showProgress" as const,
                    title: "Show progress",
                    desc: "Display a progress bar to participants.",
                  },
                  {
                    key: "spamProtection" as const,
                    title: "Spam protection",
                    desc: "Hidden honeypot field and per-device rate limiting. No CAPTCHA.",
                  },
                  {
                    key: "progressiveWithinSection" as const,
                    title: "Progressive reveal in sections",
                    desc: "In all/section modes, show the next question only after the previous one is answered. Override per section in the editor.",
                  },
                ] as const
              ).map((toggle, index) => (
                <label
                  key={toggle.key}
                  className={`flex cursor-pointer items-center justify-between gap-4 py-4 ${
                    index === 0 ? "" : "border-t border-[#eef1f6]"
                  }`}
                >
                  <div>
                    <div className="text-[14.5px] font-medium">{toggle.title}</div>
                    <div className="mt-1 text-[13.5px] leading-5 text-gitter-muted">
                      {toggle.desc}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings[toggle.key]}
                    onChange={(event) =>
                      setSettings((prev) => ({ ...prev, [toggle.key]: event.target.checked }))
                    }
                    className="h-5 w-5 shrink-0 accent-gitter-blue"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
  );
}
