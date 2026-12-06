# Stage 7c screenshots (7c.6)

Every doctor onboarding screen at 1280 px (computer) and 820 px (tablet), 2x,
from a local production build with synthetic seeded doctors and one synthetic
woman (no real people). Taken while running the real flow end to end: the
admin sent the link, the token came from the outbox, the form was filled and
submitted, the team viewed the answers and set her Live.
`EMAIL_TEST_TO` and `DOCTOR_EXTRA_QUESTIONS_ENABLED=true` were set, as on
staging. Put them next to the 7c layout spec (A to G) in the PR.

| File | Screen |
|------|--------|
| A-welcome | A, /d/welcome/[token] on first open: heading, line, five-step progress row |
| A2-whole-page-submitted | A to F on one page after Submit, reloaded: every answer kept, every step ticked |
| B-about-you | B, About you, filled in: Other languages open, preview card, the server refusing a GIF named .png |
| C-appointments | C, own booking page with its two https links, Teams, hours |
| D-fees | D, three fees, medical aid claims, "Mandi takes no share" |
| E-before | E, the twelve every woman answers, the draft list of extra questions, the note to the team |
| F1-agreements-refused | F, three of four ticked: Submit refused |
| F2-submitted | F, after Submit: the time each agreement was ticked, the thank-you |
| G1-admin-sent | G, /admin/doctors pills (Not sent, Sent, Started, Live) and "Link sent" |
| G2-admin-live-locked | G, Edit for a doctor who has only started: Live is locked |
| G3-admin-submitted | G, Submitted pill, Send again, View answers |
| G4-view-answers, G5-view-answers-agreements | G, View answers: everything from A to F, read-only |
| G6-admin-live | G, after the team set her Live |
| H-link-expired | A resent (cancelled) link: "This link has expired". Expired and wrong tokens show the same page |
| I-her-your-doctor | Her "Your doctor" page with what the doctor filled in (7c.2) |
| J-her-extra-questions | Her "Before your consultation" with her doctor's chosen extras, flag on (7c.5) |
| K-summary-extras | Her doctor's summary showing her extra answers, flag on (7c.5) |

The photo upload stores in S3, which a local build does not have, so the
screens show the initials circle; the server-side check (JPEG or PNG by the
file's bytes, 5 MB) is what B shows.
