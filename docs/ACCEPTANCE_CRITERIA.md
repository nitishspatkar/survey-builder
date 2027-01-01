# Acceptance criteria

This is the product checklist for Survey Builder. Use it when reviewing or changing behavior. Do not change live survey content while verifying.

## Researcher access

- Researchers sign in with their own account. There is no public researcher registration.
- A signed-in researcher can change their own password from Account. The next sign-in uses the new password.
- Super-admin can open every survey and the Admin page.
- A collaborator assigned to a survey has full access to that survey: edit, publish, responses, export, and instrument PDF.
- Removing a collaborator ends their access immediately, including an already signed-in session.
- Duplicating a survey also assigns that copy to the collaborator who duplicated it.

## Survey editing

- The editor outline lists sections and questions. Clicking a question opens it for editing and scrolls the editor canvas to that question.
- Welcome title and introduction on the participant page are the survey title and description saved by the researcher.
- Settings include approximate time, consent, privacy notes, contact persons, and an editable GDPR notice with Restore default.
- Saving contacts requires a valid email address.
- A partial save must keep previously saved privacy notes, GDPR text, and each question’s Required flag unless the save explicitly changes them.
- While the survey is published, question structure and logic stay locked until the survey is closed. Pilot stays editable.
- Publish actions change the saved status only after the save succeeds.

## Publishing and links

- Statuses are Draft, Pilot, Published (`open`), and Closed.
- Pilot is invite-only. Each tester gets a personal link. The public link stays closed during pilot.
- Admin and collaborators use Staff test on the real survey page. Staff tests are stored but excluded from Pilot and Live panels, stats, and export.
- Published surveys offer Staff test for researcher checks. The public participant link is for the live study.
- After publish, the same browser is asked not to submit twice.
- If a live or pilot submit was saved but the browser missed the success reply, a retry shows the thank-you page.
- Optional live controls: open/close dates and an access password. The password is checked on the server. It is not sent to the participant page.
- After publish, saved open and close dates stay editable. Changing the close date and saving updates the live survey.

## Participant run

- Start survey stays inactive until consent is checked.
- On the live welcome page, approximate time and any saved open/close dates sit below the introduction, with space between the introduction, the time line, and the date line. Pilot welcome does not show those dates. The close date stays open through that day. A later saved close date is the date shown.
- Participants answer one section at a time. Back and Next sit under the current section. The page does not scroll into empty space below those buttons.
- Matrix questions keep a left-to-right scale. Option names appear once above the choices. Every row and every option stay visible without sideways scrolling.
- When branching ends the survey before the last question, the last section button is Finish. A confirmation appears before review. Participants can go back and change answers. Submit still saves the response. Completing the last question keeps the normal Ready to submit path. An optional screen-out message in Settings replaces the default confirmation text.
- Section progress is shown. A second progress bar is not added.
- Required questions must be answered. A required file upload needs at least one uploaded file.
- An email question is required only when the survey logic shows it, including when interest options were selected.
- A file upload may be followed by an optional link or text question. The upload question itself is complete when files are uploaded.
- Progress is saved for up to 90 days. A returning participant can continue. A password gate does not discard that saved progress.
- Preview does not save progress or responses. Preview uploads require a signed-in researcher with access to the survey.
- Draft and closed surveys do not expose the questionnaire to participants.
- A closed public link thanks the visitor, says the survey has been closed, and shows saved contact emails so someone can still ask to participate.
- Before the open date or after the close date, the participant page uses a readable date, for example `20 March 2026`. After the close date, that page also thanks the visitor and shows saved contact emails.

## Responses and data requests

- Responses has separate Pilot and Live panels. Each panel exports its own CSV or Excel file.
- Find one response can locate a person by email, response ID, or an answer. The matching row can be reviewed, downloaded, or deleted.
- Deleting a response or a survey also deletes attached uploaded files.
- The instrument PDF downloads the saved questionnaire for supplementary material.

## Durability

- App state and responses persist with the file providers used on the survey VM.
- A damaged app-state file is not replaced with a fresh seed.
- Google Sheets storage, if enabled, keeps staff-test and browser-submit fields so Pilot/Live separation and one-submit checks still work after reload.
