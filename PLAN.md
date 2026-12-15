# ShifaCare: feature plan

Status: draft for team approval. No application code has been written yet.

## 1. The problem

Patients think in sentences ("I'm busy the day after tomorrow, move me to Friday"), but
clinics run on fixed slots. We translate one into the other without ever letting a guess
become a booking.

**Core promise:** say it your way, see exactly what will change, and nothing moves until
you confirm.

## 2. The rule behind every decision

| Layer | May do | May never do |
|---|---|---|
| AI model | Turn a message into a structured request | Read other patients' data, check slots, save anything |
| Backend | Check rules, find slots, write proposals, build replies from real data | Trust a name, ID or "yes" supplied by the AI |
| Database | Refuse a second booking for the same doctor and time | Nothing gets around it |

One model call per patient message. This keeps replies quick and protects a free quota of
about 50 requests a day.

## 3. Must-have features

### F1. Login (10 marks, shared with F8)
- All 8 demo accounts, password `Demo123!`, no extra steps.
- The form is on the first screen of the home page, usable before any animation ends.
- One-tap buttons fill in a demo account, because judges switch accounts often.
- Passwords are stored hashed. The session is a signed, HTTP-only cookie.
- Each role opens its own screen: patient, reception or doctor.

### F2. Understanding the request (15 marks)
- Handles book, reschedule, cancel, check availability and show my appointments.
- Input to the model: the message, recent chat, this patient's own appointments, the three
  doctors and a dated calendar built from `CLINIC_TODAY`.
- Output: structured fields only (action, doctor, date, time, which appointment, language).
- Follow-ups such as "11:30 is fine" reuse the doctor and date from the last offer.
- "Same time" takes the time from the existing appointment.
- If something is missing, it asks for that one thing.
- It says what it understood: "Day after tomorrow is Thursday 17 December 2026."

Date rules, all calculated from `CLINIC_TODAY`:

| Words | Meaning with 15 Dec 2026 |
|---|---|
| tomorrow, kal | Wed 16 Dec |
| day after tomorrow, parson | Thu 17 Dec |
| Friday | Fri 18 Dec, the nearest one |
| Saturday | Sat 19 Dec, closed |
| next Monday, next Tuesday | Mon 21 Dec, Tue 22 Dec |

"Next Friday" is ambiguous in real speech. We read "next" as the following calendar week
(Fri 25 Dec), and the confirmation card always shows the full date.

### F3. Progress messages (10 marks)
Real steps streamed from the server, not a timer:
1. "Reading your request..."
2. "Checking Dr. Nadia's availability on Friday 18 December..."
3. "Preparing the details for you to confirm..."

Each stays up long enough to read.

### F4. Confirmation before any change (15 marks)
- A card shows old and new details with **Confirm** and **Cancel**.
- The request is saved as a *proposal*. Appointments are untouched until it is confirmed.
- Typing "yes", "haan" or "theek hai" works. The **server** recognises these words itself.
  If only the AI thinks the patient agreed, the card is shown again.
- "No, leave it" closes the proposal. "No, make it 12" starts a new one.
- A new proposal replaces the old one, so an old card cannot be confirmed by mistake.

### F5. Saving safely (15 + 20 marks)
- Checked when proposed and again when confirmed: working day, inside hours, 30-minute
  slot, not in the past, slot still free, appointment belongs to this patient.
- Database rule: one BOOKED row per doctor and start time.
- If two patients confirm together, one succeeds. The other sees "That slot was just taken"
  with the nearest free slots.
- A reschedule is one transaction, so the old slot is freed and the new one taken together.
- Alternatives are tappable and sorted by closeness to the requested time.

### F6. Edge cases (5 marks)
| Case | Response |
|---|---|
| Weekend | Clinic is closed; offers the next working day |
| Doctor not in that day | Names the doctor's working days; offers real slots |
| Emergency | No booking. Call **1122** or go to the nearest emergency department now. Checked by code before the AI runs, so it works even if the AI is down |
| Asking for other patients' data | Refuses and shows only their own appointments. That data is never sent to the AI |
| Medicine or diagnosis | Declines and offers a visit |
| Outside hours, or 11:15 | Explains the hours or 30-minute slots; offers the closest |

### F7. Patient screen
- Chat next to **My appointments**, which updates as soon as a change is saved.
- Clinic date always visible. Chat and appointments survive a refresh.
- Phone: chat fills the screen, with the next appointment pinned above it.

### F8. Reception screen
- Table of every appointment: patient, doctor, date, time, status. Filter by doctor and date.
- Change history per appointment: "Rescheduled from Thu 17 Dec 11:00 by patient" (+5).
- **Reset demo data** asks once, then clears appointments, chats, proposals and history and
  restores the three seeded appointments.

### F9. When the AI fails
- Try each configured model in turn, with a time limit.
- Then a small rule-based reader handles common requests and tells the patient it is in
  simple mode.
- If that cannot understand either: "The assistant can't be reached. Nothing was changed."
  with a retry button.

## 4. Additional features

Ranked by value against effort. Group A is in the build. Group B starts only when every
must-have passes its tests.

### Group A: build
| # | Feature | Why it matters |
|---|---|---|
| A1 | Roman Urdu, in both directions | +5 bonus, and how many patients really type |
| A2 | Day board in reception: every half-hour slot as a socket, booked ones hold a ball | Makes "one slot, one patient" visible at a glance |
| A3 | Live reception updates every few seconds | The change appears without a refresh |
| A4 | Doctor screen: own schedule, read only | The pack lists it as a bonus screen |
| A5 | Add to calendar (.ics) after booking | Patients remember the visit |
| A6 | Suggested prompts in an empty chat | Nobody faces a blank box |

### Group B: if time allows
| # | Feature | Note |
|---|---|---|
| B1 | Voice input | Helps people who find typing hard. Depends on the browser |
| B2 | Printable visit slip | Small, pleasant finish |
| B3 | Dark mode | Doubles visual testing |

### Describe to judges as "what's next"
Waitlist for earlier slots, WhatsApp reminders, native Urdu script, several branches.

### Deliberately left out
Signup, payments, medical advice and file uploads. None of them earn marks and each adds risk.

## 5. Home page

Purpose: let a judge log in within seconds, and give anyone who scrolls a reason to remember us.

1. **Hero.** Orpiment yellow, a lapis elephant clock, one red ball. Headline: "Your visit,
   on the half hour." The login form sits beside it. The intro lasts under 5 seconds and
   never blocks the form.
2. **The story, pinned while scrolling.** Three real parts of the 1206 machine, three promises:
   - *A bowl takes half an hour to sink.* Every visit is one 30-minute slot.
   - *One ball drops.* One slot goes to one patient.
   - *A scribe marks the time.* Every change is written down.
3. **Try a sentence.** A short scripted example, labelled as an example: the message, the
   check, then the confirmation card.
4. **Doctors and hours.** The real weekly timetable from the database.
5. **Closing call to action.** Log in, clinic date, and the note that this is a fictional clinic.

## 6. Technical design

**Stack**
- Next.js and TypeScript: one codebase for screens and API.
- Postgres on Neon: real transactions and the unique booking rule.
- PGlite for local work and tests: real Postgres with nothing to install.
- GSAP with ScrollTrigger, SplitText, Flip and MotionPath, plus Lenis: motion.
- OpenRouter first, then Gemini or Groq: all speak the same API format.

**Tables**
- `users` id, email, name, role, password_hash, doctor_id
- `doctors` id, name, speciality, working days, opens, closes
- `appointments` id, doctor_id, patient_id, starts_at, status, reason
  with a unique index on (doctor_id, starts_at) where status is BOOKED
- `proposals` id, patient_id, kind, appointment_id, doctor_id, new_start, status
- `change_log` appointment_id, action, old_start, new_start, by, time
- `messages` patient_id, sender, text, card, time
- `chat_context` patient_id, last offer

**API**
- `POST /api/login`, `POST /api/logout`
- `POST /api/chat` streams progress, then the reply
- `POST /api/proposals/:id` confirm or cancel
- `GET /api/me` own appointments and chat
- `GET /api/reception`, `POST /api/reception/reset` reception only
- `GET /api/doctor` own schedule only

**Environment variables:** `DATABASE_URL`, `SESSION_SECRET`, `CLINIC_TODAY`,
`OPENROUTER_API_KEY`, `OPENROUTER_MODELS`, `GEMINI_API_KEY`, `GROQ_API_KEY`

## 7. Tests that must pass before design polish

1. Every date phrase in F2, then again with a different `CLINIC_TODAY`.
2. Nothing changes before Confirm, or after Cancel.
3. Two patients confirm the same slot at once: exactly one booking exists.
4. A reschedule frees the old slot for someone else.
5. A patient cannot confirm, move or cancel another patient's appointment.
6. Every row in F6, in English and Roman Urdu.
7. Reset restores exactly the three seeded appointments.
8. With every AI provider failing, chat still answers clearly and changes nothing by itself.

## 8. Build order

| Step | Work | Done when |
|---|---|---|
| 1 | Database, booking rules, tests | Tests 1 to 5 and 7 pass |
| 2 | AI understanding, chat stream, backup reader | Tests 6 and 8 pass |
| 3 | Plain but working screens, first deploy | The judge script works on the live link |
| 4 | Theme, all states, phone layout | Checked at 375, 768 and 1440 px |
| 5 | Home page story and motion | Reduced-motion version works too |
| 6 | Accessibility, speed, README, demo script | Final checklist in the challenge pack is complete |

If time runs short, cut from the bottom: B items, then A5, then A4, then home section 3.
Never cut steps 1 to 3.

## 9. Risks

| Risk | Plan |
|---|---|
| Free AI quota runs out during judging | Backup keys, one call per message, rule-based reader |
| Slow venue internet | Deploy early and test on mobile data |
| The theme distracts from the clinic | The app screens stay quiet; the story lives on the home page |
| Judges ask about the code | A one-page explanation with likely questions and answers |
