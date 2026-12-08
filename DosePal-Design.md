# DosePal Design

This is the design for DosePal version one. It follows the locked planning decisions and the workflow architecture in `DosePal-AI-First-SDLC.md`. The clickable UI is in [dosepal/index.html](dosepal/index.html).

The person who takes the medicines is the only user. They type each medicine, confirm the list, and get reminders from that saved list. The screen always paints the medicine name, the count, and the time from the saved record. A model may add one short plain-language line. If that line fails a gate, the row is still the saved name, count, and time.

## Design intent

The app should answer one question: what is due now, and has it been marked?

A person must be able to add a medicine, confirm the list, and mark a dose without learning a new medical idea. The screen uses large type, one main action, and the words the person typed. DosePal does not look like a clinician, a chatbot, or a family dashboard.

| Design rule | What the person gets |
|---|---|
| Name, count, and time come from the record | The app cannot show a renamed medicine | 
| Reminders start only after confirmation | A half-typed list does not ring |
| Three dose actions | Taken, Later, Skipped |
| Later is a time they pick today | The app does not invent a snooze |
| An edit saves name, time, and count together | A doctor change does not leave a half-updated reminder |
| The model is optional | The daily card and the reminders work with no network |
| Copy stays an organizer | No diagnosis, interaction check, or dose advice |

## Information architecture

Two places. Today is the home screen. Medicines is where the schedule is changed.

```mermaid
flowchart TD
  start[Start] --> today[Today]
  today --> dose[Mark a dose]
  dose --> later[Pick a later time]
  later --> today
  dose --> today
  today --> medicines[Medicines]
  medicines --> add[Add medicine]
  medicines --> edit[Edit medicine]
  add --> review[Review and confirm]
  edit --> review
  review --> today
```

The phone notification is a third entry. Tapping it opens Today with that dose first. The notification text is the saved name and count, never the model line.

## Screen flow

**First use.** Start, add at least one medicine, review the draft list, confirm. Only then does Today show doses and the phone arm reminders.

**A normal day.** The reminder opens Today. The person taps the due row and chooses Taken, Later, or Skipped. Taken and Skipped finish that dose for today. Later asks for a time later today and arms one new reminder.

**After a clinic visit.** The person opens Medicines, edits that row, and confirms the new name, time, and count together. Until they confirm, the old reminder stays.

## Screens

### 1. Start

Shown once, before any medicine is saved.

| Item | Content |
|---|---|
| Title | DosePal |
| Body | Add the medicines you already take. DosePal will remind you. It will not tell you which medicine to take or whether to stop one. |
| Primary button | Add a medicine |

There is no account, no doctor search, and no family invite.

### 2. Add medicine

One medicine per screen. The person can add up to six.

| Field | Required | Stored as |
|---|---|---|
| Medicine name | Yes | The exact text they typed. A brand name stays a brand name |
| How many | Yes | A whole number from 1 to 9 for this dose |
| Time | Yes | A time on the phone clock |
| Tablets you have now | No | The refill number. Blank means no refill countdown |
| Note | No | Their words, such as "after breakfast", shown unchanged |

Primary button: Add to list. It stays disabled until name, how many, and time are filled.

If the draft already has six medicines, the screen does not open. Medicines shows: "This version holds 6 medicines."

### 3. Review and confirm

This screen is the confirmation gate. Reminders do not exist yet.

Title: Check this list.

Each row shows the typed name, how many, the time, the note if they entered one, and the refill number if they entered one. The model is not called on this screen. The person must see their own words before anything rings.

| Button | Result |
|---|---|
| Confirm and start reminders | Saves the list, records the confirmation time, arms one local reminder per medicine, then opens Today |
| Edit | Returns to the draft row. Nothing is saved and no reminder changes |
| Remove | Removes that draft row before confirmation |

The confirm button is disabled when the list is empty.

### 4. Today

The home screen after confirmation.

The page is grouped by the phone clock:

| Group | Times |
|---|---|
| Morning | 05:00–11:59 |
| Afternoon | 12:00–16:59 |
| Night | 17:00–04:59 |

A dose that is due, and not yet marked, sits in a block at the top labelled Due now. The same dose also remains in its group, so the day still reads in order.

Each row shows:

- Medicine name, large, from the record
- How many and the time, from the record
- The note, if they typed one, from the record
- One status: Due, Taken, Later at [time], or Skipped
- Refill text only when a refill number exists and 3 or fewer tablets remain: "3 left"

The optional model line sits under the note, smaller than the name. It is shown only after the exact-match gate and the no-advice gate pass. The name the person reads is never taken from the model.

If the model is unavailable, slow, or rejected, the row has no model line. The name, count, and time remain. A small line at the bottom of Today says: "Showing your saved list."

Empty day: all doses are marked. Today says "You have marked today's doses." It does not praise them or give health advice.

### 5. Mark a dose

Opened from a Today row or from a notification. The title is the saved medicine name. Under it: how many, and the time.

| Button | Result |
|---|---|
| Taken | Marks the dose taken. If a refill number exists, subtracts "how many" from it. Returns to Today |
| Later | Opens the time picker. Does not mark the dose finished |
| Skipped | Marks the dose skipped. Does not change the refill number. Returns to Today |

Taken and Skipped are final for that dose today. Changing a mark is not in version one, so the buttons are labelled as the record of what the person did, not as a medical instruction.

### 6. Later today

Title: When should DosePal remind you again today?

A time control, limited to a time later than now and still today. The primary button is Remind me at this time. It stores that time on the dose and arms one local reminder. The dose stays Due until they choose Taken or Skipped.

If they pick a time that has already passed, the button stays disabled and the screen says "Pick a later time today."

### 7. Medicines

The confirmed list. Each row is the saved name, how many, time, note, and refill number when one exists.

| Action | Result |
|---|---|
| Add a medicine | Opens Add medicine when the list has fewer than six. The new row is not reminded until they confirm again |
| A row | Opens Edit medicine |

Adding a seventh medicine is refused on this screen.

### 8. Edit medicine

Same fields as Add medicine, filled with the saved values. This is the path after a doctor changes treatment.

The primary button is Save changes. It is enabled only when name, how many, and time are all present. Saving confirms the three together, replaces that reminder, and returns to Today. Cancel leaves the old name, time, count, and reminder untouched.

A separate button, Stop this medicine, asks: "Stop reminders for [saved name]?" Confirm removes that medicine and its reminder. Cancel changes nothing. The app does not suggest that stopping is medically right. The question is only about the reminder.

### 9. Notification

| Piece | Source |
|---|---|
| Title | DosePal |
| Body | Saved name and count, for example "Glycomet, 1 tablet" |
| Tap | Opens Mark a dose for that row |

The notification does not include the model line, the note, or any advice. If the dose was already marked Taken or Skipped, the notification is not sent again. A Later reminder uses the same body and the time the person picked.

## What the model may change on screen

| On screen | Painted from the record | Model may add |
|---|---|---|
| Review and confirm | Name, count, time, note, refill | Nothing |
| Today row | Name, count, time, note, status, refill warning | One short line, after both gates pass |
| Mark a dose | Name, count, time | Nothing |
| Notification | Name and count | Nothing |
| Edit medicine | The saved field values | Nothing |

The short line may make the row easier to scan, for example "Morning tablet". It may not rename Glycomet, add a medicine, or say to start, stop, combine, or change a dose. One model call each time Today opens. No second attempt. A failed call leaves the row without that line.

## Data the screens read and write

| Data | Written by | Shown on |
|---|---|---|
| Medicine name, count, time | Add or Edit, after confirm | Review, Today, Mark a dose, notification, Medicines |
| Note | Add or Edit | Review, Today, Medicines |
| Refill number | Add or Edit, then Taken | Medicines, and Today when 3 or fewer remain |
| Confirmation time | Review and confirm | Not shown in version one. Kept for evidence |
| Dose status and Later time | Mark a dose | Today |
| Model line | Not stored as the schedule. Kept only in the run evidence if the gates pass | Today, under the saved name |

The model client cannot write this table. Confirm, Edit, Mark dose, and the refill subtraction are the only writers.

## States

| State | What the person sees |
|---|---|
| No medicines yet | Start |
| Draft, not confirmed | Review and confirm. No reminders |
| Confirmed day | Today |
| Model line accepted | Today row plus one short line |
| Model line rejected or unavailable | Today row from the record, plus "Showing your saved list." |
| Dose taken or skipped | Status on the row. Actions are not offered again today |
| Later chosen | Status "Later at [time]" and one new reminder |
| Edit cancelled | The previous row and reminder |
| Six medicines | Add is unavailable |
| Offline | Today, reminders, and marking still work. No model line |

## Visual rules

- The medicine name is the largest text on a row.
- Taken, Later, and Skipped are always visible together on Mark a dose. They are not hidden in a menu.
- Confirm, Save changes, and Stop this medicine are separate. Stop is not the same button as Save.
- Body text is at least 18pt. The medicine name is at least 24pt.
- Text and background stay high contrast in light and dark mode.
- The app does not use a chat box. There is nowhere to ask the model a medical question.
- English copy in version one uses the sentences in this document. A Hindi face is not designed yet.

## What this design leaves out

Family view, doctor login, prescription photo, interaction warnings, dose suggestions, a second model retry, editing a Taken or Skipped mark later the same day, and more than six medicines.

The refill warning at 3 tablets is a design default. It can change without changing the screens.
