import Link from "next/link";
import { GitterBrand } from "@/components/gitter/brand";
import { requireResearcherSession } from "@/lib/auth/session";
import { logoutResearcher } from "@/app/researcher/login/actions";

export const instant = false;

function GuideFigure({
  src,
  alt,
  caption,
}: {
  src: string;
  alt: string;
  caption: string;
}) {
  return (
    <figure className="mt-5 overflow-hidden rounded-[14px] border border-gitter-line bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      {/* eslint-disable-next-line @next/next/no-img-element -- static guide assets; avoid optimizer crop quirks */}
      <img src={src} alt={alt} className="block h-auto w-full" />
      <figcaption className="border-t border-gitter-line px-4 py-2.5 text-[12.5px] leading-5 text-gitter-muted">
        {caption}
      </figcaption>
    </figure>
  );
}

export default async function ResearcherHelpPage() {
  await requireResearcherSession();

  return (
    <div className="min-h-screen bg-gitter-canvas">
      <header className="flex h-[60px] items-center justify-between border-b border-gitter-line bg-white px-8">
        <GitterBrand size="sm" />
        <div className="flex items-center gap-3 text-sm text-gitter-muted-2">
          <Link
            href="/researcher/dashboard"
            className="rounded-lg px-2 py-1.5 text-gitter-muted no-underline hover:bg-[#eef2f7]"
          >
            Surveys
          </Link>
          <Link
            href="/researcher/account"
            className="rounded-lg px-2 py-1.5 text-gitter-muted no-underline hover:bg-[#eef2f7]"
          >
            Password
          </Link>
          <form action={logoutResearcher}>
            <button
              type="submit"
              className="rounded-lg px-2 py-1.5 text-gitter-muted hover:bg-[#eef2f7]"
            >
              Sign out
            </button>
          </form>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[860px] px-8 py-14">
        <h1 className="m-0 text-[32px] font-semibold tracking-[-0.025em]">Admin guide</h1>
        <p className="mt-2 text-[15px] leading-6 text-gitter-muted">
          A short overview of how to build, pilot, publish, and manage surveys in Gitter Survey
          Builder.
        </p>

        <nav className="mt-8 rounded-[14px] border border-gitter-line bg-white px-5 py-4 text-[14px]">
          <div className="text-[12.5px] font-medium uppercase tracking-[0.04em] text-gitter-muted">
            On this page
          </div>
          <ul className="mt-2 flex list-none flex-col gap-1.5 p-0 text-gitter-blue">
            <li>
              <a href="#surveys" className="no-underline hover:underline">
                Surveys dashboard
              </a>
            </li>
            <li>
              <a href="#edit" className="no-underline hover:underline">
                Edit, logic, and settings
              </a>
            </li>
            <li>
              <a href="#publish" className="no-underline hover:underline">
                Pilot, publish, and public links
              </a>
            </li>
            <li>
              <a href="#collaborators" className="no-underline hover:underline">
                Collaborators
              </a>
            </li>
            <li>
              <a href="#responses" className="no-underline hover:underline">
                Responses and abandonment
              </a>
            </li>
            <li>
              <a href="#participants" className="no-underline hover:underline">
                What participants experience
              </a>
            </li>
          </ul>
        </nav>

        <section id="surveys" className="mt-10 scroll-mt-8">
          <h2 className="m-0 text-[20px] font-semibold">Surveys dashboard</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-[14.5px] leading-6 text-gitter-ink-soft">
            <li>
              Create a blank survey or import from a document. New surveys start as{" "}
              <b>Draft</b>.
            </li>
            <li>
              Each row shows status (draft / pilot / published / closed). Pilot and published
              rows offer Staff test. Draft and closed rows offer Preview.
            </li>
            <li>
              Use <b>Instrument</b> or <b>Download instrument</b> to save a PDF of the current
              saved survey for a paper appendix. Save first if you have unsaved edits.
            </li>
            <li>Use ··· to duplicate or delete a survey. Deleting also removes its responses.</li>
            <li>
              Use <b>Password</b> in the header to change the password for the account you are
              signed in with.
            </li>
          </ul>
          <GuideFigure
            src="/guide/guide-dashboard.png"
            alt="Surveys dashboard with status badges and row actions"
            caption="Dashboard: create surveys, check status, and open Responses, Staff test or Preview, Edit, and Instrument."
          />
        </section>

        <section id="edit" className="mt-10 scroll-mt-8">
          <h2 className="m-0 text-[20px] font-semibold">Edit, logic, and settings</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-[14.5px] leading-6 text-gitter-ink-soft">
            <li>
              <b>Edit</b> — add sections and questions, drag to reorder. Dragging a section moves
              its questions with it. Collapse sections in the outline; drag the outline edge to
              widen it.
            </li>
            <li>
              <b>Logic map</b> — branching rules (skip, end, jump). Fix red issues before
              piloting.
            </li>
            <li>
              <b>Settings</b> — branding, approximate time required, consent, the editable
              GDPR notice, additional privacy notes, contact persons, and spam protection.
              Participants take the survey one section at a time. Restore default puts the
              standard GDPR text back.
            </li>
            <li>
              Click <b>Save</b> often. Published surveys lock structure until you close them;
              pilot stays editable.
            </li>
          </ul>
          <GuideFigure
            src="/guide/guide-edit.png"
            alt="Survey editor with outline and question cards"
            caption="Edit: outline on the left, welcome text and questions in the canvas. Use Save in the header."
          />
          <GuideFigure
            src="/guide/guide-logic.png"
            alt="Logic map showing branching arrows between questions"
            caption="Logic map: coloured arrows are jumps. Select a question chip to edit its rules."
          />
        </section>

        <section id="publish" className="mt-10 scroll-mt-8">
          <h2 className="m-0 text-[20px] font-semibold">Pilot, publish, and public links</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-[14.5px] leading-6 text-gitter-ink-soft">
            <li>
              <b>Start pilot</b> to trial with invited people. Add <b>Pilot testers</b> by email
              on Publish — each gets a personalized link. Only those starts count in pilot
              stats. Admin and collaborators use <b>Staff test</b> on the real survey page.
            </li>
            <li>
              <b>Promote to published</b> when ready for live collection. <b>End pilot</b> /
              <b> Close survey</b> stops new responses. People who still open the shared link
              see a thank-you that the survey has been closed, plus the contact emails saved
              in Settings if they would still like to take part.
            </li>
            <li>
              <b>Public link</b> is for the live study and can be shared widely. During pilot it
              stays closed. Set a short <b>Link name</b> under Publish (e.g.{" "}
              <code className="rounded bg-[#f1f5f9] px-1">/s/ai-pilot</code>).
            </li>
            <li>
              Optional live settings: open/close dates and access password. After publish, the
              live welcome page shows approximate time and those dates below the introduction.
              The close date stays open through that day, and you can change it later and save.
              The password is checked on the server and is not shown on the participant page.
              If branching ends the survey early, you can add a screen-out message in Settings.
              Leave it blank to use the default text.
            </li>
            <li>
              <b>Copy link</b> is for participants. It is not the same as inviting a collaborator.
            </li>
          </ul>
          <GuideFigure
            src="/guide/guide-publish.png"
            alt="Publish tab with public link, access controls, and collaborators"
            caption="Publish: pilot and promote, Link name, Collaborators, Pilot testers, staff test, and the closed public link."
          />
        </section>

        <section id="collaborators" className="mt-10 scroll-mt-8">
          <h2 className="m-0 text-[20px] font-semibold">Collaborators</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-[14.5px] leading-6 text-gitter-ink-soft">
            <li>
              On the <b>Publish</b> tab (Collaborators card in the screenshot above), invite
              someone by email. Copy the invite link and send it to them.
            </li>
            <li>
              They choose their own password, then sign in at the researcher login. They get{" "}
              <b>full access</b> to that survey (edit, publish, responses).
            </li>
            <li>
              Remove access anytime from the same Collaborators card. Platform-wide Admin (super
              admin only) can still manage accounts across surveys.
            </li>
          </ul>
        </section>

        <section id="responses" className="mt-10 scroll-mt-8">
          <h2 className="m-0 text-[20px] font-semibold">Responses and abandonment</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-[14.5px] leading-6 text-gitter-ink-soft">
            <li>
              Open <b>Responses</b> for submitted answers, duration, and device (mobile /
              desktop). Pilot and live runs each have their own panel and stats.
            </li>
            <li>
              Each panel shows who started, completed, or left, plus where people stopped.
              Analysis uses completed answers only.
            </li>
            <li>
              Each panel has its own Export button for that run’s CSV or Excel file. Exclude
              individual responses from export if needed.
            </li>
            <li>
              Use Find one response with an email, response ID, or answer. Open that row to
              download or delete that person’s data.
            </li>
            <li>
              Completed responses stay until you delete them or the survey. Unfinished drafts
              are kept for up to 90 days.
            </li>
          </ul>
          <GuideFigure
            src="/guide/guide-responses.png"
            alt="Responses page with completion and abandonment summary"
            caption="Responses: Find one response, then separate Pilot and Live panels with their own stats and Export."
          />
        </section>

        <section id="participants" className="mt-10 scroll-mt-8">
          <h2 className="m-0 text-[20px] font-semibold">What participants experience</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-[14.5px] leading-6 text-gitter-ink-soft">
            <li>
              During pilot they open a personal invite link. After publish they use the public
              link. They agree to consent, then answer. The live welcome page shows approximate
              time and any saved open or close date below the introduction. Before the open date
              or after the close date, the page shows a readable date. Start stays inactive
              until consent is checked. Progress is saved for up to 90 days so they can return
              later on the same browser. If a live or pilot submit was saved but the browser
              missed the success reply, a retry shows the thank-you page.
            </li>
            <li>
              If you change the survey while someone has a draft, matching answers are restored
              where possible.
            </li>
            <li>
              When branching ends the survey before the last question, the section button
              becomes Finish. They see a confirmation, can go back and change answers, then
              submit and finish. The response is still saved.
            </li>
            <li>
              Matrix questions keep a left-to-right scale. Option names appear once above
              the choices, and participants do not need to scroll sideways.
            </li>
            <li>
              Use <b>Staff test</b> for a real saved run. <b>Preview</b> is only a quick look
              and does not save progress. Download the instrument PDF when you need the
              current saved questionnaire as supplementary material.
            </li>
          </ul>
          <GuideFigure
            src="/guide/guide-participant.png"
            alt="Participant welcome screen with consent and start options"
            caption="Staff test welcome: your welcome content, consent, and Start survey. Start stays inactive until consent is checked."
          />
        </section>

        <p className="mt-12 text-[13.5px] text-gitter-muted">
          Tip: keep this Guide tab open while you set up a new survey. For product questions beyond
          this page, contact your Gitter admin.
        </p>

        <div className="mt-6 pb-10">
          <Link
            href="/researcher/dashboard"
            className="inline-flex h-10 items-center rounded-[10px] bg-gitter-blue px-4 text-sm font-medium no-underline hover:bg-gitter-blue-hover hover:!text-white"
            style={{ color: "#ffffff" }}
          >
            Back to surveys
          </Link>
        </div>
      </main>
    </div>
  );
}
