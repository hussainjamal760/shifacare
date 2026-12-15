# ShifaCare: your visit, on the half hour

Book, move or cancel a clinic visit by writing the way you talk, in English or Roman Urdu.
The assistant works out what you mean, the clinic's database decides what is possible, and
nothing changes until you confirm.

- **Live app:** https://shifacare-theta.vercel.app
- **Demo video:** _to be added_
- **Team:** _team name, team ID and members to be added_

## The problem

Patients think in sentences: "I'm busy the day after tomorrow, move me to Friday." Clinics run
on fixed slots. An AI that guesses between the two can double-book a doctor or move a visit
nobody agreed to. ShifaCare keeps the easy conversation and removes the guessing.

## How it works

1. The patient writes a message.
2. The AI model turns it into a small structured request: action, doctor, date, time.
3. Our code checks the date against the patient's own words, then checks the real schedule.
4. The patient sees a card with the old and new details.
5. Only Confirm (or a plain "yes" / "haan") saves it. Reception sees it within seconds.

| Promise | How it is kept |
|---|---|
| Never double-book | A unique database index on doctor and start time for booked visits, plus a check when the card is shown and again when it is confirmed |
| Never change without consent | Requests are saved as proposals. One function changes appointments, and it needs the signed-in patient's open proposal. "Yes" is recognised by our code, not by the model |
| Never book outside hours | Working days, hours, half-hour slots and past times are checked in code |
| Never show another patient's data | Every query uses the patient ID from the signed session. The model is only given that patient's own visits |
| Emergencies come first | Detected in code before any model is called, with advice to call 1122 |
| Keeps working if the AI fails | Several models are tried in turn, then a rule-based reader handles common requests and says it is in simple mode |

## Features

- Chat that remembers the conversation: "11:30 is fine", "no, make it Monday", "nahi rehne do"
- Progress messages that name the doctor and date being checked
- Nearest free slots offered as buttons when a time is not available
- My appointments, updated at once, with Add to calendar
- Reception: every visit, filters by doctor and date, change history, a live day board, and Reset demo data
- Doctor screen with that doctor's own schedule

## The theme: a clock that moved every half hour

In 1206 the engineer Ismail al-Jazari described an elephant-shaped water clock. A pierced bowl
took half an hour to sink; then a ball dropped, the figures moved and the cycle began again,
while a scribe's pen marked the minutes. Our clinic also runs on half-hour slots, so each part
has a job in the interface:

- **The ball is a booked visit.** It sits in one socket, so a slot visibly belongs to one person.
- **The scribe's pen shows progress** while the assistant checks.
- **The scribe's record is the change history.**

The drawing is a simplified interpretation, and accounts of the mechanism differ in small
details. Sources:
[University of Bern](https://trail.unibe.ch/nacht_der_forschung/the_elephant_clock/index_eng.html),
[Google Arts & Culture](https://artsandculture.google.com/story/pAXRB_VVgvZHKw),
[Wikipedia](https://en.wikipedia.org/wiki/Elephant_clock).
The design system is in [DESIGN.md](DESIGN.md).

## Demo logins

Password for every account: `Demo123!`

| Email | Role |
|---|---|
| reception@shifacare.example | Reception |
| bilal@shifacare.example | Patient, Bilal Hassan |
| usama@shifacare.example | Patient, Usama Tariq |
| rabia@shifacare.example | Patient, Rabia Anwar |
| hira@shifacare.example | Patient, Hira Siddiqui |
| nadia@ / kashif@ / amna@shifacare.example | Doctors |

## Stack

Next.js and TypeScript, Postgres on Neon, GSAP and Lenis for motion, hosted on Vercel.
Claude reads the messages, with OpenRouter, Gemini and Groq supported as backups.

## Run it

Needs Node 22.18 or newer.

```bash
npm install
cp .env.example .env.local   # optional: the app runs without it
npm run dev                  # http://localhost:3000
npm test                     # booking rules, language and whole conversations
npm run judge -- <url>       # plays the judge's tests on a running site, then resets it
```

Without `DATABASE_URL` the app uses PGlite, a real Postgres engine stored in `.pglite`. Tables
and demo data are created on first start.

## Environment variables

| Name | Purpose |
|---|---|
| `CLINIC_TODAY` | The clinic's date, `2026-12-15`. The only place it is set |
| `DATABASE_URL` | Postgres connection string |
| `SESSION_SECRET` | Signs the login cookie. Required in production |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | First AI provider. The model defaults to `claude-opus-5-5` |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODELS` | Backup AI provider; models separated by commas |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Backup AI provider |
| `GROQ_API_KEY`, `GROQ_MODEL` | Backup AI provider |

## Code map

| File | Job |
|---|---|
| `lib/booking.ts` | Every appointment rule, and the only function that saves changes |
| `lib/schema.ts` | Tables, the unique booking index, seed data and reset |
| `lib/ai.ts` | The model prompt, provider fallback and answer validation |
| `lib/reader.ts` | Dates, times, yes/no, emergencies and the backup reader |
| `lib/assistant.ts` | One chat turn, and every sentence the assistant says |
| `lib/session.ts` | Login cookie and role checks |

## Known limitations

- The clinic's time is fixed at 09:00 on `CLINIC_TODAY`, as the challenge requires.
- "Next Friday" is read as the Friday of the following week. The card always shows the full date.
- Simple mode understands common requests only.
- Free AI models have daily limits.
- Roman Urdu is supported; Urdu script is not yet.

## What we would build next

A waitlist for earlier slots, WhatsApp reminders, Urdu script and voice, and more than one branch.
