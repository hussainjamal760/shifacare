# ShifaCare design system: The House of Windows

## Idea

A clinic visit is a window of time, so the clinic is a building whose windows are its calendar.
Each floor is a doctor, each window is a half hour, and a lit window is taken.

The building borrows from the bimaristans, the courtyard hospitals of the medieval Islamic world:
Nur al-Din's in Damascus (1154) and Qalawun's in Cairo (1284). Visitors enter through the "n" of
"window" in the headline, fly over the city past those dates, and arrive at the front door.

Modern, not costume: one white architectural model, one tiled dome, no photographs, no ornament
that does not carry information.

## Colour

| Token | Value | Role |
|---|---|---|
| `--ink` | #15315f | Text, headers, primary buttons, window frames |
| `--ivory` | #f1eee3 | Page background and the model's world |
| `--surface` | #fbf9f2 | Chat and panels |
| `--light` | #d9f24b | A lit window: taken slots, confirmations, the one main action |
| `--tile` | #1f9fb0 | Dome and tilework, in the model only |
| `--soft` | #4b5a78 | Secondary text |
| `--danger` | #a8261c | Errors, emergencies, destructive actions |

Contrast: ink on ivory 11.1, ink on light 10.2, soft on ivory 6.0, danger on its background 5.8.
Control borders are at least 3.5. Status is never shown by colour alone.

## Type

- **Instrument Serif** for headings, names and times: narrow, so it can be very large.
- **Figtree** for everything people read or press.

## Shapes

- A slot is always an arched window: dark glass when free, lit when taken, grey when the doctor is out.
- Controls 10px, panels 20px. One shadow, on the confirmation card, because it needs an answer.
- Tall side tabs with a circled plus open panels that slide in like a leaf.

## Motion

| Moment | Motion | Meaning |
|---|---|---|
| Opening | Shutters part in the headline | The model has loaded |
| Scrolling | The camera goes through the window, over the city and up to the door | You are arriving |
| Choosing a day | Windows light one after another | This is that day's real schedule |
| Checking | Three windows glow in turn | Work is happening |
| Confirming | A light flies from the button to its window | This is what changed |

Transform and opacity only outside the canvas. With reduced motion the journey becomes a normal page
and nothing plays by itself.

## Voice

Calm, exact and brief. Full dates always. Replies follow the patient's language.
