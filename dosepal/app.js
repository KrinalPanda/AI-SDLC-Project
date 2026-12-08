const STORAGE_KEY = "dosepal-v1"
if (new URLSearchParams(location.search).has("reset")) localStorage.removeItem(STORAGE_KEY)
const app = document.querySelector("#app")
const timers = []

const state = load()

app.addEventListener("click", onClick)
app.addEventListener("submit", onSubmit)
app.addEventListener("input", onInput)
window.addEventListener("focus", () => {
  rollDay()
  render()
})
setInterval(() => {
  if (state.screen === "today") render()
}, 30000)

render()

function load() {
  const blank = {
    screen: "start",
    medicines: [],
    pending: [],
    confirmedAt: null,
    form: null,
    activeId: null,
    stopId: null,
    today: todayKey(),
  }
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null")
    if (!saved || !Array.isArray(saved.medicines)) return blank
    return {
      ...blank,
      medicines: saved.medicines,
      confirmedAt: saved.confirmedAt || null,
      screen: saved.confirmedAt ? "today" : saved.medicines.length ? "review" : "start",
      today: todayKey(),
    }
  } catch {
    return blank
  }
}

function persist() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      medicines: state.medicines,
      confirmedAt: state.confirmedAt,
    }),
  )
}

function todayKey() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, "0")
  const day = String(now.getDate()).padStart(2, "0")
  return `${now.getFullYear()}-${month}-${day}`
}

function rollDay() {
  const key = todayKey()
  if (state.today === key) return
  state.today = key
  state.medicines.forEach((medicine) => {
    medicine.status = "due"
    medicine.laterTime = null
    medicine.day = key
  })
  persist()
  armFutureReminders()
}

function uid() {
  return crypto.randomUUID()
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]
  })
}

function formatTime(value) {
  const [hour, minute] = value.split(":").map(Number)
  const date = new Date()
  date.setHours(hour, minute, 0, 0)
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
}

function minutes(value) {
  const [hour, minute] = value.split(":").map(Number)
  return hour * 60 + minute
}

function nowMinutes() {
  const now = new Date()
  return now.getHours() * 60 + now.getMinutes()
}

function groupName(value) {
  const time = minutes(value)
  if (time >= 5 * 60 && time <= 11 * 60 + 59) return "Morning"
  if (time >= 12 * 60 && time <= 16 * 60 + 59) return "Afternoon"
  return "Night"
}

function tabletWord(count) {
  return Number(count) === 1 ? "1 tablet" : `${count} tablets`
}

function stockLabel(count) {
  return Number(count) === 1 ? "1 tablet you have now" : `${count} tablets you have now`
}

function statusLabel(medicine) {
  if (medicine.status === "taken") return "Taken"
  if (medicine.status === "skipped") return "Skipped"
  if (medicine.status === "later" && medicine.laterTime) return `Later at ${formatTime(medicine.laterTime)}`
  return "Due"
}

function isFinished(medicine) {
  return medicine.status === "taken" || medicine.status === "skipped"
}

function isDueNow(medicine) {
  if (medicine.status === "later" && medicine.laterTime) return nowMinutes() >= minutes(medicine.laterTime)
  if (medicine.status !== "due") return false
  return nowMinutes() >= minutes(medicine.time)
}

function reminderBody(medicine) {
  return `${medicine.name}, ${tabletWord(medicine.count)}`
}

function modelLine(medicine) {
  return `${groupName(medicine.time)} tablet`
}

function passesGates(line) {
  if (/\b(start|stop|combine|increase|decrease|don't take|do not take|change the dose|change your dose)\b/i.test(line)) {
    return false
  }
  const text = line.toLowerCase()
  return state.medicines.every((medicine) => {
    const name = medicine.name.trim().toLowerCase()
    if (!name || name.length < 3) return true
    return !text.includes(name)
  })
}

function splitTime(value) {
  if (!/^\d{2}:\d{2}$/.test(value || "")) return { hour: "", minute: "", period: "" }
  let hour = Number(value.slice(0, 2))
  const period = hour >= 12 ? "PM" : "AM"
  hour %= 12
  if (hour === 0) hour = 12
  return { hour: String(hour), minute: value.slice(3, 5), period }
}

function joinTime(hour, minute, period) {
  if (!hour || !minute || !period) return ""
  let hour24 = Number(hour) % 12
  if (period === "PM") hour24 += 12
  return `${String(hour24).padStart(2, "0")}:${minute}`
}

function blankForm(medicine) {
  const parts = splitTime(medicine?.time)
  return {
    id: medicine?.id || null,
    name: medicine?.name || "",
    count: medicine?.count ? String(medicine.count) : "",
    time: medicine?.time || "",
    hour: parts.hour,
    minute: parts.minute,
    period: parts.period,
    refill: medicine?.refill == null ? "" : String(medicine.refill),
    note: medicine?.note || "",
    mode: medicine ? "edit" : "create",
  }
}

function formIsValid(form) {
  const count = Number(form.count)
  const refillBlank = form.refill === ""
  const refill = Number(form.refill)
  return (
    form.name.trim().length > 0 &&
    Number.isInteger(count) &&
    count >= 1 &&
    count <= 9 &&
    /^\d{2}:\d{2}$/.test(form.time) &&
    (refillBlank || (Number.isInteger(refill) && refill >= 0))
  )
}

function formToMedicine(form, existing) {
  return {
    id: existing?.id || form.id || uid(),
    name: form.name.trim(),
    count: Number(form.count),
    time: form.time,
    note: form.note.trim(),
    refill: form.refill === "" ? null : Number(form.refill),
    status: existing?.status || "due",
    laterTime: existing?.laterTime || null,
    day: todayKey(),
  }
}

function plannedList() {
  return state.medicines.concat(state.pending)
}

function render() {
  rollDay()
  const confirmed = Boolean(state.confirmedAt)
  const showNav = confirmed && (state.screen === "today" || state.screen === "medicines")
  app.classList.toggle("with-nav", showNav)
  app.innerHTML = `${screenHtml()} ${showNav ? navHtml() : ""} ${state.stopId ? stopHtml() : ""}`
}

function screenHtml() {
  if (state.screen === "start") return startHtml()
  if (state.screen === "add" || state.screen === "edit") return formHtml()
  if (state.screen === "review") return reviewHtml()
  if (state.screen === "dose") return doseHtml()
  if (state.screen === "later") return laterHtml()
  if (state.screen === "medicines") return medicinesHtml()
  return todayHtml()
}

function startHtml() {
  return `
    <section class="screen">
      <h1>DosePal</h1>
      <p class="lede">Add the medicines you already take. DosePal will remind you. It will not tell you which medicine to take or whether to stop one.</p>
      <div class="actions">
        <button class="primary" type="button" data-action="add-first">Add a medicine</button>
      </div>
    </section>`
}

function formHtml() {
  const form = state.form || blankForm()
  const editingSaved = state.screen === "edit"
  const title = editingSaved || form.mode === "edit" ? "Edit medicine" : "Add a medicine"
  const primary = editingSaved ? "Save changes" : "Add to list"
  const valid = formIsValid(form)
  return `
    <section class="screen">
      <button class="back" type="button" data-action="form-back">Back</button>
      <h1>${title}</h1>
      <form id="medicine-form">
        <label class="field"><span>Medicine name</span><input id="medicine-name" name="name" required maxlength="40" autocomplete="off" value="${escapeHtml(form.name)}"></label>
        <label class="field"><span>How many</span>
          <select name="count" required>
            <option value="" ${form.count ? "" : "selected"}>Choose</option>
            ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((count) => `<option value="${count}" ${String(count) === form.count ? "selected" : ""}>${count}</option>`).join("")}
          </select>
        </label>
        <fieldset class="field">
          <legend>Time</legend>
          <div class="time-row">
            <select name="hour" aria-label="Hour" required>
              <option value="" ${form.hour ? "" : "selected"}>Hour</option>
              ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((hour) => `<option value="${hour}" ${String(hour) === form.hour ? "selected" : ""}>${hour}</option>`).join("")}
            </select>
            <select name="minute" aria-label="Minute" required>
              <option value="" ${form.minute ? "" : "selected"}>Minute</option>
              ${["00", "05", "10", "15", "20", "25", "30", "35", "40", "45", "50", "55"].map((minute) => `<option value="${minute}" ${minute === form.minute ? "selected" : ""}>${minute}</option>`).join("")}
            </select>
            <select name="period" aria-label="AM or PM" required>
              <option value="" ${form.period ? "" : "selected"}>AM or PM</option>
              <option value="AM" ${form.period === "AM" ? "selected" : ""}>AM</option>
              <option value="PM" ${form.period === "PM" ? "selected" : ""}>PM</option>
            </select>
          </div>
        </fieldset>
        <label class="field"><span>Tablets you have now</span><input name="refill" type="number" min="0" inputmode="numeric" value="${escapeHtml(form.refill)}"></label>
        <label class="field"><span>Note</span><textarea name="note" maxlength="80">${escapeHtml(form.note)}</textarea></label>
        <p class="hint">Optional. For example, after breakfast.</p>
      </form>
      <div class="actions">
        <button class="primary" type="submit" form="medicine-form" ${valid ? "" : "disabled"}>${primary}</button>
        ${editingSaved ? `<button class="secondary" type="button" data-action="cancel-edit">Cancel</button><button class="stop" type="button" data-action="ask-stop">Stop this medicine</button>` : ""}
      </div>
    </section>`
}

function reviewHtml() {
  const rows = plannedList()
  return `
    <section class="screen">
      <h1>Check this list.</h1>
      <div class="stack">
        ${rows.map((medicine) => reviewRow(medicine, state.pending.includes(medicine) || !state.confirmedAt)).join("")}
      </div>
      <div class="actions">
        <button class="primary" type="button" data-action="confirm" ${rows.length ? "" : "disabled"}>Confirm and start reminders</button>
        <button class="secondary" type="button" data-action="add-another" ${rows.length >= 6 ? "disabled" : ""}>Add another</button>
      </div>
    </section>`
}

function reviewRow(medicine, canChange) {
  return `
    <article class="row">
      <span class="medicine-name">${escapeHtml(medicine.name)}</span>
      <p class="meta">${escapeHtml(tabletWord(medicine.count))} · ${escapeHtml(formatTime(medicine.time))}</p>
      ${medicine.note ? `<p class="meta">${escapeHtml(medicine.note)}</p>` : ""}
      ${medicine.refill == null ? "" : `<p class="meta">${escapeHtml(stockLabel(medicine.refill))}</p>`}
      ${
        canChange
          ? `<div class="inline-actions">
              <button type="button" data-action="edit-row" data-id="${medicine.id}">Edit</button>
              <button type="button" data-action="remove-row" data-id="${medicine.id}">Remove</button>
            </div>`
          : ""
      }
    </article>`
}

function todayHtml() {
  const medicines = state.medicines
  const due = medicines.filter(isDueNow)
  const finished = medicines.length > 0 && medicines.every(isFinished)
  const lines = medicines.map(modelLine)
  const accepted = lines.every(passesGates)
  const groups = ["Morning", "Afternoon", "Night"]
    .map((name) => {
      const items = medicines.filter((medicine) => groupName(medicine.time) === name)
      if (!items.length) return ""
      return `<section class="group"><h2 class="group-label">${name}</h2>${items.map((medicine) => doseRow(medicine, accepted)).join("")}</section>`
    })
    .join("")
  return `
    <section class="screen">
      <h1>Today</h1>
      ${due.map(noticeHtml).join("")}
      ${finished ? `<p class="empty-day">You have marked today's doses.</p>` : ""}
      ${
        due.length
          ? `<section class="due-now"><h2 class="group-label">Due now</h2>${due.map((medicine) => doseRow(medicine, accepted)).join("")}</section>`
          : ""
      }
      ${groups}
      ${accepted ? "" : `<p class="footer-note">Showing your saved list.</p>`}
    </section>`
}

function noticeHtml(medicine) {
  return `
    <button class="notice" type="button" data-action="open-dose" data-id="${medicine.id}">
      <span class="notice-kicker">DosePal</span>
      <span class="medicine-name">${escapeHtml(reminderBody(medicine))}</span>
    </button>`
}

function doseRow(medicine, accepted) {
  const line = modelLine(medicine)
  const showLine = accepted && passesGates(line)
  const refill = medicine.refill != null && medicine.refill <= 3 ? `${medicine.refill} left` : ""
  return `
    <button class="row" type="button" data-action="open-dose" data-id="${medicine.id}">
      <span class="medicine-name">${escapeHtml(medicine.name)}</span>
      <p class="meta">${escapeHtml(tabletWord(medicine.count))} · ${escapeHtml(formatTime(medicine.time))}</p>
      ${medicine.note ? `<p class="meta">${escapeHtml(medicine.note)}</p>` : ""}
      ${showLine ? `<p class="model-line">${escapeHtml(line)}</p>` : ""}
      <span class="status ${escapeHtml(medicine.status)}">${escapeHtml(statusLabel(medicine))}</span>
      ${refill ? `<p class="meta">${escapeHtml(refill)}</p>` : ""}
    </button>`
}

function doseHtml() {
  const medicine = state.medicines.find((item) => item.id === state.activeId)
  if (!medicine) return todayHtml()
  const finished = isFinished(medicine)
  return `
    <section class="screen">
      <button class="back" type="button" data-action="go-today">Back</button>
      <h1>${escapeHtml(medicine.name)}</h1>
      <p class="lede">${escapeHtml(tabletWord(medicine.count))} · ${escapeHtml(formatTime(medicine.time))}</p>
      ${finished ? `<p class="status ${escapeHtml(medicine.status)}">${escapeHtml(statusLabel(medicine))}</p>` : ""}
      ${
        finished
          ? ""
          : `<div class="actions">
              <button class="primary" type="button" data-action="mark-taken">Taken</button>
              <button class="secondary" type="button" data-action="open-later">Later</button>
              <button class="secondary" type="button" data-action="mark-skipped">Skipped</button>
            </div>`
      }
    </section>`
}

function laterHtml() {
  const selected = state.form?.laterTime || ""
  const lateEnough = selected && minutes(selected) > nowMinutes()
  return `
    <section class="screen">
      <button class="back" type="button" data-action="open-active-dose">Back</button>
      <h1>When should DosePal remind you again today?</h1>
      <label class="field"><span>Time</span><input id="later-time" type="time" value="${escapeHtml(selected)}"></label>
      <p class="hint later-hint" ${selected && !lateEnough ? "" : "hidden"}>Pick a later time today.</p>
      <div class="actions">
        <button class="primary" type="button" data-action="save-later" ${lateEnough ? "" : "disabled"}>Remind me at this time</button>
      </div>
    </section>`
}

function medicinesHtml() {
  const full = state.medicines.length >= 6
  return `
    <section class="screen">
      <h1>Medicines</h1>
      ${full ? `<p class="lede">This version holds 6 medicines.</p>` : ""}
      <div class="stack">
        ${state.medicines
          .map(
            (medicine) => `
            <button class="row" type="button" data-action="edit-saved" data-id="${medicine.id}">
              <span class="medicine-name">${escapeHtml(medicine.name)}</span>
              <p class="meta">${escapeHtml(tabletWord(medicine.count))} · ${escapeHtml(formatTime(medicine.time))}</p>
              ${medicine.note ? `<p class="meta">${escapeHtml(medicine.note)}</p>` : ""}
              ${medicine.refill == null ? "" : `<p class="meta">${escapeHtml(stockLabel(medicine.refill))}</p>`}
            </button>`,
          )
          .join("")}
      </div>
      <div class="actions">
        <button class="primary" type="button" data-action="add-saved" ${full ? "disabled" : ""}>Add a medicine</button>
      </div>
    </section>`
}

function navHtml() {
  return `
    <nav class="nav" aria-label="Main">
      <button type="button" data-action="go-today" ${state.screen === "today" ? 'aria-current="page"' : ""}>Today</button>
      <button type="button" data-action="go-medicines" ${state.screen === "medicines" ? 'aria-current="page"' : ""}>Medicines</button>
    </nav>`
}

function stopHtml() {
  const medicine = state.medicines.find((item) => item.id === state.stopId)
  if (!medicine) return ""
  return `
    <div class="dialog-backdrop">
      <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="stop-title">
        <p id="stop-title">Stop reminders for ${escapeHtml(medicine.name)}?</p>
        <div class="stack">
          <button class="stop" type="button" data-action="confirm-stop">Stop reminders</button>
          <button class="secondary" type="button" data-action="cancel-stop">Cancel</button>
        </div>
      </div>
    </div>`
}

function onClick(event) {
  const target = event.target.closest("[data-action]")
  if (!target) return
  const action = target.dataset.action
  const id = target.dataset.id
  if (action === "add-first" || action === "add-another" || action === "add-saved") openAdd()
  if (action === "form-back") formBack()
  if (action === "cancel-edit") cancelEdit()
  if (action === "confirm") confirmList()
  if (action === "edit-row") editRow(id)
  if (action === "remove-row") removeRow(id)
  if (action === "open-dose") openDose(id)
  if (action === "go-today") goToday()
  if (action === "go-medicines") {
    state.screen = "medicines"
    render()
  }
  if (action === "mark-taken") markTaken()
  if (action === "mark-skipped") markSkipped()
  if (action === "open-later") {
    state.form = { laterTime: "" }
    state.screen = "later"
    render()
  }
  if (action === "open-active-dose") openDose(state.activeId)
  if (action === "save-later") saveLater()
  if (action === "edit-saved") editSaved(id)
  if (action === "ask-stop") {
    state.stopId = state.activeId
    render()
  }
  if (action === "cancel-stop") {
    state.stopId = null
    render()
  }
  if (action === "confirm-stop") confirmStop()
}

function onInput(event) {
  const form = event.target.form
  if (form && form.id === "medicine-form") {
    state.form = readForm(form, state.form)
    const button = app.querySelector('button[type="submit"]')
    if (button) button.disabled = !formIsValid(state.form)
    return
  }
  if (event.target.id === "later-time") {
    state.form = { laterTime: event.target.value }
    const lateEnough = Boolean(state.form.laterTime) && minutes(state.form.laterTime) > nowMinutes()
    const button = app.querySelector('[data-action="save-later"]')
    const hint = app.querySelector(".later-hint")
    if (button) button.disabled = !lateEnough
    if (hint) hint.hidden = !state.form.laterTime || lateEnough
  }
}

function onSubmit(event) {
  event.preventDefault()
  if (event.target.id !== "medicine-form") return
  state.form = readForm(event.target, state.form)
  if (!formIsValid(state.form)) return
  if (state.screen === "edit") saveEdit()
  else saveDraft()
}

function readForm(form, current) {
  const data = new FormData(form)
  return {
    ...(current || blankForm()),
    name: String(data.get("name") || ""),
    count: String(data.get("count") || ""),
    hour: String(data.get("hour") || ""),
    minute: String(data.get("minute") || ""),
    period: String(data.get("period") || ""),
    time: joinTime(String(data.get("hour") || ""), String(data.get("minute") || ""), String(data.get("period") || "")),
    refill: String(data.get("refill") || ""),
    note: String(data.get("note") || ""),
  }
}

function openAdd() {
  if (plannedList().length >= 6) return
  state.form = blankForm()
  state.screen = "add"
  render()
}

function saveDraft() {
  const medicine = formToMedicine(state.form)
  const list = state.confirmedAt ? state.pending : state.medicines
  const index = list.findIndex((item) => item.id === medicine.id)
  if (index >= 0) list[index] = { ...list[index], ...medicine, status: list[index].status, laterTime: list[index].laterTime }
  else list.push(medicine)
  state.form = null
  state.screen = "review"
  render()
}

function editRow(id) {
  const medicine = plannedList().find((item) => item.id === id)
  if (!medicine) return
  state.form = { ...blankForm(medicine), mode: "edit" }
  state.screen = "add"
  render()
}

function removeRow(id) {
  state.medicines = state.medicines.filter((item) => item.id !== id)
  state.pending = state.pending.filter((item) => item.id !== id)
  if (!plannedList().length && !state.confirmedAt) state.screen = "start"
  render()
}

function confirmList() {
  if (!plannedList().length) return
  state.medicines = plannedList().map((medicine) => ({ ...medicine, day: todayKey() }))
  state.pending = []
  state.confirmedAt = state.confirmedAt || new Date().toISOString()
  state.screen = "today"
  persist()
  if ("Notification" in window && Notification.permission === "default") {
    Notification.requestPermission().then(() => armFutureReminders())
  } else {
    armFutureReminders()
  }
  render()
}

function formBack() {
  if (state.screen === "edit") {
    cancelEdit()
    return
  }
  state.form = null
  if (!state.confirmedAt && state.medicines.length) state.screen = "review"
  else if (state.confirmedAt && state.pending.length) state.screen = "review"
  else state.screen = state.confirmedAt ? "medicines" : "start"
  render()
}

function editSaved(id) {
  const medicine = state.medicines.find((item) => item.id === id)
  if (!medicine) return
  state.activeId = id
  state.form = { ...blankForm(medicine), mode: "edit" }
  state.screen = "edit"
  render()
}

function saveEdit() {
  const index = state.medicines.findIndex((item) => item.id === state.activeId)
  if (index < 0 || !formIsValid(state.form)) return
  const existing = state.medicines[index]
  const next = formToMedicine(state.form, existing)
  const changed = next.name !== existing.name || next.count !== existing.count || next.time !== existing.time
  state.medicines[index] = {
    ...next,
    status: changed ? "due" : existing.status,
    laterTime: changed ? null : existing.laterTime,
  }
  state.form = null
  state.screen = "today"
  persist()
  armFutureReminders()
  render()
}

function cancelEdit() {
  state.form = null
  state.stopId = null
  state.screen = "medicines"
  render()
}

function confirmStop() {
  state.medicines = state.medicines.filter((item) => item.id !== state.stopId)
  state.stopId = null
  state.form = null
  if (!state.medicines.length) {
    state.confirmedAt = null
    state.screen = "start"
  } else {
    state.screen = "today"
  }
  persist()
  armFutureReminders()
  render()
}

function openDose(id) {
  if (!state.medicines.some((item) => item.id === id)) return
  state.activeId = id
  state.screen = "dose"
  render()
}

function goToday() {
  state.screen = state.confirmedAt ? "today" : "start"
  render()
}

function markTaken() {
  const medicine = state.medicines.find((item) => item.id === state.activeId)
  if (!medicine || isFinished(medicine)) return
  medicine.status = "taken"
  if (medicine.refill != null) medicine.refill = Math.max(0, medicine.refill - medicine.count)
  persist()
  goToday()
}

function markSkipped() {
  const medicine = state.medicines.find((item) => item.id === state.activeId)
  if (!medicine || isFinished(medicine)) return
  medicine.status = "skipped"
  persist()
  goToday()
}

function saveLater() {
  const medicine = state.medicines.find((item) => item.id === state.activeId)
  const laterTime = state.form?.laterTime
  if (!medicine || !laterTime || minutes(laterTime) <= nowMinutes()) return
  medicine.status = "later"
  medicine.laterTime = laterTime
  persist()
  armFutureReminders()
  goToday()
}

function armFutureReminders() {
  timers.splice(0).forEach(clearTimeout)
  if (!("Notification" in window) || Notification.permission !== "granted") return
  const now = nowMinutes()
  state.medicines.forEach((medicine) => {
    if (isFinished(medicine)) return
    const when = medicine.status === "later" && medicine.laterTime ? medicine.laterTime : medicine.time
    const delayMinutes = minutes(when) - now
    if (delayMinutes <= 0) return
    timers.push(
      setTimeout(() => {
        if (isFinished(medicine)) return
        new Notification("DosePal", { body: reminderBody(medicine) })
      }, delayMinutes * 60 * 1000),
    )
  })
}

armFutureReminders()
