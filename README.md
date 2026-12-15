# ShifaCare: every visit has its own window

Book, move or cancel a clinic visit by writing the way you talk, in English or Roman Urdu.
The assistant works out what you mean, the clinic's database decides what is possible, and
nothing changes until you confirm.

- **Live app:** https://shifacare-theta.vercel.app
- **Demo video:** _to be added_
- **Team:** _team name, team ID and members to be added_

![The home page: the "n" of "window" is an opening onto the 3D clinic](docs/home.webp)

| The clinic is the calendar | The assistant, with your doctor |
|---|---|
| ![Three floors of windows, one lit because it is taken](docs/clinic.webp) | ![The chat beside a 3D model of Dr. Nadia and the patient's visits](docs/assistant.webp) |

![Choosing a day and a window in the calendar](docs/calendar.webp)

**In three lines:** You say it your way. The clinic's schedule decides what is possible. Nothing moves until you say yes.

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
- A waitlist: "Tell me if it opens" on any taken slot. When someone moves or cancels, the people waiting are offered it in the chat, with nobody named. The first to confirm gets it
- "What I checked" under each answer: what was understood, then every rule in order, so anyone can see the decision is the schedule's and not the AI's
- A calendar of windows: pick a day, tap a window, confirm in the chat
- The doctor you are talking about, as a 3D model beside the chat, with that day's six windows behind them
- Booking by voice: speak a request and the answer is spoken back, in English or Roman Urdu, including the free times. A switch reads every answer aloud, and each answer has its own Listen button. It uses the device's own voices, so quality varies
- My appointments, updated at once, with Add to calendar
- Reception: every visit, filters by doctor and date, change history, a live day board, and Reset demo data
- Doctor screen with that doctor's own schedule

## The theme: the house of windows

A visit is a window of time, so our clinic is a building whose windows are its calendar. Each floor
is a doctor, each window is a half hour, and a lit window is taken. The home page reads the real
schedule, so the model always shows the truth, without naming anyone.

The building follows the bimaristans, the courtyard hospitals of the medieval Islamic world. You
enter through the "n" in the word "window" and fly past four dates: Ibn Sina's Canon of Medicine
(finished around 1025), Nur al-Din's hospital in Damascus (1154), the Cairo hospital that Sultan
Qalawun built after being treated in Damascus (1284), and ours.

The 3D city is built in code with Three.js; there are no image or model files. Sources:
[AramcoWorld](https://www.aramcoworld.com/articles/2017/the-islamic-roots-of-the-modern-hospital),
[Nur al-Din Bimaristan](https://en.wikipedia.org/wiki/Nur_al-Din_Bimaristan),
[The Canon of Medicine](https://en.wikipedia.org/wiki/The_Canon_of_Medicine).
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

Next.js and TypeScript, Postgres on Neon, Three.js for the 3D city, GSAP and Lenis for motion, hosted on Vercel.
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
| `lib/speech.ts` | What an answer sounds like when read aloud |
| `components/scene.ts`, `components/rooms.ts` | The 3D clinic and the doctors' rooms |
| `scripts/judge.mjs` | Plays the judge's tests against any running copy |

## Known limitations

- The clinic's time is fixed at 09:00 on `CLINIC_TODAY`, as the challenge requires.
- "Next Friday" is read as the Friday of the following week. The card always shows the full date.
- Simple mode understands common requests only.
- Free AI models have daily limits.
- Roman Urdu is supported; Urdu script is not yet.
- Speech uses the browser's recogniser and the device's voices, so it depends on both. Without them the chat works as usual.
- Vague times such as "any time in the morning" are not understood precisely yet.
- The demo accounts and their password are public by design, and all data is fictional.

## What we would build next

A waitlist for earlier slots, WhatsApp reminders, Urdu script and voice, and more than one branch.
