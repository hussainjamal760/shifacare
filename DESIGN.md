# ShifaCare design system: The Half-Hour Clock

## Idea

In 1206 the engineer Ismail al-Jazari described an elephant-shaped water clock. Inside it, a
pierced bowl took half an hour to fill and sink. Then a ball dropped, the figures moved and
the cycle began again. A seated scribe's pen marked the minutes in between.

ShifaCare also runs on the half hour. The clock is not decoration; each part has a job:

| Clock part | Job in the product |
|---|---|
| Ball | A booked visit. The only vermilion object in the interface |
| Empty socket | A free slot |
| Scribe's pen | Progress while the assistant is checking |
| Sinking bowl | Waiting for a page or list to load |
| Scribe's record | The change history |

**Modern, not costume:** flat geometric shapes, no parchment, no arches, no ornamental
borders, no imitation calligraphy. The yellow hero is the one loud moment. App screens are quiet.

## Colour

Inspired by manuscript pigments.

| Token | Value | Role |
|---|---|---|
| `--orpiment` | #F5B82E | Home hero, app header accent |
| `--lapis` | #17246B | Text, primary buttons, illustration |
| `--vermilion` | #D8371F | The ball, and nothing else |
| `--verdigris` | #0F6B5C | Confirm, success, free |
| `--madder` | #9A1B45 | Errors, emergency, destructive actions |
| `--page` | #F3F5FC | App background |
| `--surface` | #FFFFFF | Cards, chat, inputs |
| `--ink-soft` | #4A5488 | Secondary text |
| `--edge` | #7A84B4 | Input and control borders |
| `--mint` / `--rose` / `--sun` | #DDF1EC / #FBE6EC / #FFF0C9 | Success, error and notice backgrounds |

Measured contrast:

| Pair | Ratio |
|---|---|
| Lapis on orpiment | 7.85 |
| Lapis on page | 12.84 |
| White on lapis | 13.99 |
| Ink-soft on page | 6.61 |
| White on verdigris | 6.41 |
| Verdigris on mint | 5.45 |
| Madder on rose | 6.74 |
| Edge on surface (borders need 3.0) | 3.63 |

Vermilion on orpiment is only 2.63. There the ball always has a lapis outline, and vermilion
is never used for text. Status is never shown by colour alone.

## Type

- **Display: Reem Kufi.** Geometric, drawn from Kufic lettering. Headings and large times.
- **Text: Readex Pro.** Made for easy reading, with Arabic-script support for Urdu later.

| Step | Size / line height | Use |
|---|---|---|
| Hero | clamp(44px, 7vw, 104px) / 1.0 | Home headline |
| H1 | 40 / 44 | Section headings |
| H2 | 28 / 34 | Screen titles |
| H3 | 20 / 28 | Card titles, appointment times |
| Body | 16 / 26 | Chat and text |
| Small | 14 / 20 | Table details, helper text |

Sentence case everywhere. No all-caps labels. Lines stay under 70 characters.

## Space, shape, depth

- Spacing: 4, 8, 12, 16, 24, 32, 48, 72, 112.
- Radius by meaning: controls 10, panels 18, balls and sockets fully round.
- Depth: 1px borders. One shadow, used only by the confirmation card because it needs an answer.

## Components

- **Buttons:** primary lapis, confirm verdigris, quiet outline, destructive madder. At least
  44px high. Focus ring 3px lapis with a 2px gap, or white on lapis.
- **Slot rail:** one socket per half hour with its time. Free is an empty ring; booked holds
  the ball. Patients see free or booked, never a name.
- **Confirmation card:** old time, new time, doctor, full date, Cancel and Confirm. After an
  answer it becomes a one-line record with no buttons.
- **Progress line:** the scribe's pen plus the current step, announced to screen readers.
- **Clinic date:** always in the header: "Clinic date: Tue 15 Dec 2026".

## States

| Screen | Loading | Empty | Error | Success |
|---|---|---|---|---|
| Login | Button shows "Logging in..." | - | "Email or password is incorrect." | Opens the right screen |
| Chat | Scribe's pen and step text | Greeting and suggested prompts | What failed, "Nothing was changed", Try again | Full date repeated |
| My appointments | Sinking bowl | "No visits booked. Ask for one in the chat." | Retry | New visit marked |
| Reception | Sinking bowl | "No appointments match these filters." and Clear filters | Retry | "Demo data reset" |

## Motion

Transform and opacity only.

| Moment | Motion | Meaning |
|---|---|---|
| Hero intro, under 5s | Bowl sinks, ball drops, bird turns, headline settles | Tells the half-hour story |
| Story section | Pinned; scrolling drives the clock | The visitor runs the machine |
| Checking | The scribe's pen sweeps | Work is happening |
| Confirm | The ball travels from card to appointment | This is what changed |
| Reschedule | The visit glides to its new place in the list | Same visit, new time |
| Slot taken | The ball meets a full socket and returns | Two cannot fit |
| Primary button on home | Slight pull toward the pointer | Invites the action |
| Bird on home | Turns toward the pointer | One small delight |
| Page change | One ball wipe, under 500ms | Home to app |

- Feedback takes 150 to 300ms and never blocks typing or clicking.
- With reduced motion: no pinning, smooth scroll, wipe or travel. The clock shows its finished
  state and changes fade in.
- Lenis runs on the home page only, so chat scrolling stays native.

## Voice

Calm, exact and brief, like a good receptionist. Full dates always. Replies follow the
patient's language. No jokes near health, and no apology without a next step.

- "11:00 on Friday 18 December 2026 is free. Move your visit from Thursday 17 December 2026 at 11:00?"
- "Dr. Nadia is already booked at that time. The nearest free times are 10:30 and 11:30."
- "Friday 18 December 2026 ko 11:00 baje slot khaali hai. Appointment move kar doon?"

## History notes for the README

Say "described in 1206": the date belongs to al-Jazari's book, and accounts differ on small
details of the mechanism. Our drawing is a simplified interpretation.

Sources: [University of Bern](https://trail.unibe.ch/nacht_der_forschung/the_elephant_clock/index_eng.html),
[Google Arts & Culture, 1001 Inventions](https://artsandculture.google.com/story/pAXRB_VVgvZHKw),
[Wikipedia](https://en.wikipedia.org/wiki/Elephant_clock)
