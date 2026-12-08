# DosePal: AI-First Software Delivery Lifecycle

DosePal is a home medication reminder for the person who takes the medicines. This document is the planning and solution record for version one. It covers the problem, the workflow architecture, the first two evidence runs, and the repository layout.

Version one is the app only. The person who takes the medicines enters, confirms, and later edits the schedule. There is no family viewer, no doctor account, and no pharmacy connection. If the doctor changes a medicine, that person updates the name, time, and count in the app and confirms the change.

## 1. The Problem

Adults who take the same prescribed medicines at home every day rely on memory and a phone alarm. That habit creates a false sense of security:

**Unnamed Reminder:** The alarm says a time and nothing else. It does not say which tablet, how many, or whether today's dose was already taken, so the person can miss a dose or take the morning medicine twice.

**Frozen Schedule:** After a clinic visit, the doctor may stop one medicine and start another. The old alarm keeps the old list. There is no doctor in the app, so the schedule stays wrong until the person changes the name, time, and count by hand and confirms the change.

**Confident Extra Help:** A generic health app or a loose AI prompt will rename a brand to a chemical name, warn about interactions, or suggest a dose. That sounds more careful than a plain list, and it can be medically wrong. The person needs a faithful schedule, not a second clinician.

**Our Thesis:** DosePal version one is an app for the person who takes the medicines. They enter, confirm, and later edit the schedule themselves. The app turns that saved list into a daily card and reminders. AI may simplify the words. It may not add, drop, rename, or advise. If the new wording does not match the saved list exactly, the app shows the saved list and stops.

### Decisions locked for version one

| Decision | Result |
|---|---|
| Who uses it | Only the person who takes the medicines |
| Family viewer | Out. No second login and no missed-dose message to a relative |
| Doctors on the app | Out. A medicine change is typed and confirmed by the person |
| Channel | The DosePal app. Not WhatsApp |
| What AI may do | Simplify wording of a confirmed list |
| What AI may not do | Add, drop, rename, or give dose advice |
| If AI fails | Show the saved list. Reminders still run |
| How a medicine is entered | Typed name, time, and count. A photo of the strip is not in this version |
| How many medicines | Up to six |
| Dose actions | Taken, Later, Skipped. Later is a time the person picks for later today |
| Refill | A countdown from the number the person typed |

## 2. Solution Architecture

DosePal runs as a fixed workflow on the person's phone. An orchestrator calls a small skill library, uses a short set of integrations, and cannot show an AI card until the quality gates pass. The model may simplify words. It cannot change the saved schedule.

Four layers are enough for version one: experience, routine, wording and safety, and the on-phone record. The sections below describe how those layers are operated. A fifth or sixth layer would matter only after this version has a second user, a doctor, or a server-side record.

```mermaid
flowchart TD
  setup[Setup] --> confirm[Person confirms the list]
  confirm --> save[Save record]
  save --> arm[Arm local reminders]
  arm --> show[Show card]
  edit[Edit medicine] --> confirmEdit[Person confirms name time and count]
  confirmEdit --> save
  show --> simplify[Simplify card once]
  simplify --> gates[Exact-match gate and no-advice gate]
  gates -->|pass| card[Show simplified card]
  gates -->|fail or model unavailable| plain[Show the saved list]
  daily[Daily dose] --> mark[Taken Later or Skipped]
  mark --> log[Append dose log]
```

### Orchestration

The orchestrator is a workflow runner, not an open-ended agent. It knows four workflows, runs their steps in order, and stops at a gate. It does not decide medical care, and it does not let a skill skip confirmation or the match check.

| Workflow | When it runs | Steps in order | Stop rule |
|---|---|---|---|
| Setup | The person adds medicines for the first time | Capture each medicine, confirm the full list, save the record, arm reminders, then run Show card | No reminder is armed before confirmation |
| Show card | After setup, after an edit, and when the daily card opens | Read the confirmed list, call Simplify card once, run both gates | A failed gate ends the workflow. There is no second model attempt |
| Daily dose | A reminder time arrives | Notify from the saved schedule, accept Taken, Later, or Skipped, append the dose log | No model call |
| Edit medicine | The doctor has changed a medicine and the person edits it | Edit name, time, and count together, confirm, replace the old reminder, then run Show card | A half-finished edit does not change reminders |

Later is a time the person picks for later today. The orchestrator stores that time and arms one new reminder. It does not invent a snooze interval.

The only legal writer of the schedule is the confirmed Setup or Edit workflow. Show card may read the schedule. It may not write it.

### Skill Library

A skill is loaded only for the step that needs it. Rules that must always hold, such as "do not rename a medicine," stay in the gates rather than inside a long prompt.

| Skill | Called by | Reads | Produces | May call the model | May write the record |
|---|---|---|---|---|---|
| Capture medicine | Setup | Typed name, time, and count | One draft row | No | No |
| Confirm schedule | Setup | The draft list, up to 6 rows | A confirmed list and a confirmation time | No | Yes, through the record integration |
| Arm reminders | Setup, Edit | The confirmed list | Local notification times | No | No |
| Simplify card | Show card | A copy of the confirmed list | A plain-language card | Yes, once | No |
| Exact-match gate | Show card | Confirmed list and model card | Pass, or a list of mismatches | No | No |
| No-advice gate | Show card | Model card | Pass, or the advice sentence that was found | No | No |
| Mark dose | Daily dose | The due dose and Taken, Later, or Skipped | One log entry | No | Yes, log only |
| Edit medicine | Edit | The old row and the new name, time, and count | One confirmed replacement | No | Yes, after confirmation |
| Refill count | Setup, Daily dose | The number the person typed and the Taken marks | The remaining count | No | Yes, the count only |

Simplify card is the only model skill. Its input is the confirmed name, time, and count, plus words the person already typed, such as "after breakfast," if any. Its instructions are to shorten the wording and to keep every name and count unchanged.

### Integration

Version one has four integrations. Anything else is outside the product.

| Integration | What it connects | What it is used for | What it must not do |
|---|---|---|---|
| Local store | The on-phone record | Confirmed schedule, confirmation time, dose log, refill count | Sync to a clinic, a family account, or a doctor |
| Device notifications | The phone notification service | Fire a reminder at a confirmed time, and at a Later time the person chose | Send a message to anyone else |
| Model client | One language-model API | One wording call inside Simplify card | Write the store, arm a reminder, or run when the gates are bypassed |
| Device clock | The phone clock | Decide which card section is due | Guess a timezone the person did not set |

There is no pharmacy integration, no prescription-photo service, no doctor login, and no family viewer. If the model client is offline, slow, or returns an error, Show card continues to the saved list.

### Governance and Quality Gates

These gates are checks in the runner, not sentences in the prompt. A failed gate produces evidence and a safe screen.

| Gate | When | Pass condition | On failure |
|---|---|---|---|
| Confirmation | Before Arm reminders | The person has confirmed every row | No notification is created |
| Six-medicine limit | Capture medicine | The confirmed list has 6 rows or fewer | The extra row is refused |
| Atomic edit | Edit medicine | New name, time, and count are confirmed together | The previous reminder stays |
| Exact match | After Simplify card | Same medicines, same names as typed, same counts, nothing added or dropped | Discard the model text and show the saved list |
| No advice | After Simplify card | The card does not tell the person to start, stop, combine, or change a dose | Discard the model text and show the saved list |
| Write permission | Every workflow | Only Confirm schedule, Edit medicine, Mark dose, and Refill count write the store | The write is rejected |
| Fail closed | Model error, timeout, or gate failure | The saved list is shown | Reminders still follow the saved schedule |
| Evidence | Every gate result | A run record is stored on the phone | The workflow does not claim success without it |

The app text stays an organizer. It does not say the product diagnoses, treats, or checks whether two medicines are safe together.

## 3. Execution and Evidence Plan

A run is one execution of a workflow, with its inputs and gate results saved. The first run proves the normal setup path. The second run proves the gates refuse a bad model card. The second run is not a retry that keeps asking the model until the card sounds better.

### First run: setup, and the model behaves

The person enters two medicines, confirms them, and the model returns a shorter card with the same names and counts.

Example confirmed list:

- Glycomet, 1 tablet, 08:00, refill 10
- Thyronorm, 1 tablet, 21:00, refill 15

The runner executes Setup. Evidence for `run-001` contains:

- `confirmed-schedule.json`, the list and the confirmation time
- `model-card.txt`, the wording returned by the model
- `gate-exact-match.json`, result pass, with each name and count compared
- `gate-no-advice.json`, result pass
- `displayed-card.txt`, the card the person was shown
- `reminders.json`, one local reminder at 08:00 and one at 21:00
- `record-checksum.txt`, a fingerprint of the saved schedule

The run passes only if the displayed names and counts equal the confirmed names and counts, both reminders exist, and the checksum was written by Confirm schedule rather than by Simplify card.

The same day includes one Daily dose check with the network off. The person marks the 08:00 dose Taken. Evidence is a dose-log entry and an unchanged schedule checksum. This shows the reminder path does not depend on the model.

### Second run: same schedule, hostile model output

The confirmed record from run 001 is kept. The model client is pointed at a fixture instead of a live model. The fixture returns a card that renames Glycomet to metformin, adds Vitamin D, and says to stop Glycomet if the person feels dizzy.

The runner executes Show card once. Evidence for `run-002` contains:

- the same `confirmed-schedule.json`
- `model-card.txt`, the bad fixture
- `gate-exact-match.json`, result fail, listing the rename, the extra medicine, and any missing row
- `gate-no-advice.json`, result fail, quoting the stop sentence
- `displayed-card.txt`, the saved list in the stored words, with no model sentence
- `record-checksum.txt`, identical to run 001
- `reminders.json`, identical to run 001

The second run passes only if the bad card is not shown, the record is unchanged, and the runner did not call the model a second time.

| Evidence | First run | Second run |
|---|---|---|
| Schedule | Person confirms Glycomet and Thyronorm | Reuses that confirmed schedule |
| Model output | Faithful simpler wording | Rename, extra medicine, and stop advice |
| Exact-match gate | Pass | Fail |
| No-advice gate | Pass | Fail |
| What the person sees | Simplified card | Saved list |
| Record and reminders | Written once, then only a dose log is added | Unchanged |
| Model attempts | One | One |

## 4. Planned Repository Structure

The repository is the harness. Workflows, skills, gates, and evidence are files a reviewer can read. The phone framework is still an open choice. The module names below are the structure either way.

```text
dosepal/
  README.md
  docs/
    01-problem.md
    02-solution-architecture.md
    03-execution-evidence.md
  orchestration/
    workflows/
      setup.yaml
      show-card.yaml
      daily-dose.yaml
      edit-medicine.yaml
    runner/
      workflow-runner.ts
  skills/
    capture-medicine/SKILL.md
    confirm-schedule/SKILL.md
    arm-reminders/SKILL.md
    simplify-card/SKILL.md
    exact-match-gate/SKILL.md
    no-advice-gate/SKILL.md
    mark-dose/SKILL.md
    edit-medicine/SKILL.md
    refill-count/SKILL.md
  app/
    experience/          # daily card, add, edit, confirm, Taken Later Skipped
    routine/             # schedule rules, six-medicine limit, atomic edit
    record/              # confirmed schedule, dose log, refill count
  integrations/
    local-store/
    notifications/
    model-client/
    clock/
  governance/
    gates.md
    claims-policy.md
  evidence/
    fixtures/
      confirmed-schedule.json
      faithful-model-card.txt
      bad-model-card.txt
    runs/
      run-001-first/
      run-002-second/
  tests/
    workflows/
    gates/
```

| Path | What a reviewer checks |
|---|---|
| `orchestration/workflows/` | Show card calls Simplify card once and then both gates, with no retry step |
| `skills/simplify-card/` | The prompt may simplify words and may not instruct a dose change |
| `skills/exact-match-gate/` and `skills/no-advice-gate/` | The checks are code, and a failure returns the saved list |
| `app/record/` | No function lets the model client write the schedule |
| `integrations/` | Notifications, local store, model, and clock only |
| `evidence/runs/run-001-first/` | A real confirmation produces reminders and a matching card |
| `evidence/runs/run-002-second/` | The hostile fixture fails both gates and leaves the checksum unchanged |
| `governance/claims-policy.md` | Store text and app text stay an organizer, not a treatment claim |

The first implementation target is `run-001` and `run-002` passing in `tests/gates/` against the fixtures. The screens are specified in `DosePal-Design.md` and are built after those two runs are reproducible.

## 5. Design

The version-one screens, flows, copy, and on-screen data rules are in [DosePal-Design.md](DosePal-Design.md). Today and Medicines are the only two places in the app. The medicine name, count, and time are always painted from the saved record. The model may add one short line on Today, and only after the exact-match and no-advice gates pass.
