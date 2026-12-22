export const STORAGE_KEY = 'mega-med.demo.bookings.v1'

export const modes = [
  { id: 'call', title: 'Перезвоните мне', detail: 'Администратор поможет выбрать время.' },
  { id: 'wish', title: 'Предложить время', detail: 'Укажите удобные вам день и время.' },
  { id: 'slot', title: 'Выбрать окно', detail: 'Выберите время в тестовом расписании.' },
]

export const statuses = [
  { id: 'new', title: 'Новая' },
  { id: 'in_progress', title: 'В работе' },
  { id: 'confirmed', title: 'Подтверждена' },
  { id: 'completed', title: 'Завершена' },
  { id: 'cancelled', title: 'Отменена' },
]
const hasStatus = (status) => statuses.some((item) => item.id === status)
const closed = (status) => status === 'cancelled' || status === 'completed'
export const validTime = (time) => typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time)

export function localDay(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

const clinicDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit',
})

export function calendarDays(now = new Date()) {
  // Срок записи заканчивается в последний день месяца, если нужного числа нет.
  const [year, month, day] = clinicDate.format(now).split('-').map(Number)
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const end = Date.UTC(year, month, Math.min(day, last))
  const days = []
  for (let t = Date.UTC(year, month - 1, day + 1); t <= end; t += 86400000) {
    days.push(new Date(t).toISOString().slice(0, 10))
  }
  return days
}

export const slotTimes = ['10:00', '11:30', '14:00', '16:30']

export function dayLabel(day, compact = false) {
  const date = new Date(day + 'T12:00:00')
  return date.toLocaleDateString('ru-RU', {
    day: 'numeric', month: compact ? 'short' : 'long', weekday: compact ? 'short' : undefined,
  })
}

export function validDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const date = new Date(day + 'T12:00:00')
  return Number.isFinite(date.getTime()) && localDay(date) === day
}

export function validPhone(phone) {
  if (typeof phone !== 'string' || !/^\+?[\d\s()\-]+$/.test(phone.trim())) return false
  const digits = phone.replace(/\D/g, '')
  return /^(?:[78]\d{10}|\d{10})$/.test(digits)
}

export function validateDraft(draft, now = new Date(), offered = slotTimes) {
  const errors = {}
  if (!modes.some((mode) => mode.id === draft.mode)) errors.mode = 'Выберите способ записи.'
  if (!draft.service?.trim()) errors.service = 'Выберите услугу.'
  if (!draft.name?.trim()) errors.name = 'Введите имя или подставьте тестовые данные.'
  if (!validPhone(draft.phone)) errors.phone = 'Введите номер в формате +7 (999) 123-45-67.'
  if (draft.mode === 'wish') {
    if (!validDay(draft.day) || draft.day < localDay(now)) errors.day = 'Выберите сегодняшний или будущий день.'
    if (!validTime(draft.time)) errors.time = 'Укажите удобное время.'
    if (!errors.day && !errors.time && new Date(draft.day + 'T' + draft.time) <= now) {
      errors.time = 'Это время уже прошло. Выберите более позднее.'
    }
  }
  if (draft.mode === 'slot' && (!calendarDays(now).includes(draft.day) || !validTime(draft.time) || !offered.includes(draft.time))) {
    errors.time = 'Выберите свободное окно в расписании.'
  }
  return errors
}

export function loadBookings(storage) {
  const raw = storage.getItem(STORAGE_KEY)
  if (raw === null) return []
  const records = JSON.parse(raw)
  if (!Array.isArray(records) || !records.every((r) =>
    r && ['id', 'mode', 'service', 'name', 'phone', 'created'].every((k) => typeof r[k] === 'string') &&
    modes.some((mode) => mode.id === r.mode) && (r.mode === 'call' || (validDay(r.day) && typeof r.time === 'string'))
  )) throw new Error('Invalid booking data')
  return records.map(normalizeRecord)
}

// В старых заявках только режим slot резервировал время.
function normalizeRecord(record) {
  const { status = 'new', revision = 0, note = '' } = record
  const appointment = record.appointment === undefined
    ? (record.mode === 'slot' ? { day: record.day, time: record.time } : null)
    : record.appointment
  if (!hasStatus(status) || !Number.isSafeInteger(revision) || revision < 0 || typeof note !== 'string' ||
      (appointment !== null && (!validDay(appointment?.day) || !validTime(appointment?.time)))) {
    throw new Error('Invalid booking workflow data')
  }
  return { ...record, status, revision, note, appointment }
}

export function isTaken(records, day, time, exceptId) {
  return records.some((r) => r.id !== exceptId && !closed(r.status) &&
    r.appointment && r.appointment.day === day && r.appointment.time === time)
}

// Блокировка защищает от одновременной правки в двух вкладках.
function withLock(operation) {
  return globalThis.navigator?.locks
    ? globalThis.navigator.locks.request(STORAGE_KEY, operation)
    : Promise.resolve().then(operation)
}

export function saveBooking(storage, draft, id, now = new Date(), offered = slotTimes) {
  return withLock(() => {
    const records = loadBookings(storage)
    const existing = records.find((r) => r.id === id)
    if (existing) return { record: existing }
    const errors = validateDraft(draft, now, offered)
    if (draft.mode === 'slot' && isTaken(records, draft.day, draft.time)) {
      errors.time = 'Это окно уже занято. Выберите другое время.'
    }
    if (Object.keys(errors).length) return { errors }

    const data = {
      id, mode: draft.mode, service: draft.service.trim(), name: draft.name.trim(),
      phone: draft.phone.trim(), created: now.toISOString(),
    }
    if (draft.mode !== 'call') {
      data.day = draft.day
      data.time = draft.time
    }
    const record = normalizeRecord(data)
    storage.setItem(STORAGE_KEY, JSON.stringify([record, ...records]))
    return { record }
  })
}

export function updateBooking(storage, id, revision, changes, now = new Date()) {
  return withLock(() => {
    const rows = loadBookings(storage)
    const index = rows.findIndex((r) => r.id === id)
    const current = rows[index]
    if (!current) return { errors: { record: 'Заявка была удалена. Обновите список.' } }
    if (current.revision !== revision) {
      return { errors: { record: 'Заявка изменилась в другой вкладке. Загрузите актуальную версию перед сохранением.' } }
    }

    const { status, note, day, time } = changes
    const errors = {}
    if (!hasStatus(status)) errors.status = 'Выберите статус заявки.'
    if (typeof note !== 'string' || note.length > 2000) errors.note = 'Допустимо до 2000 символов.'
    if ((day || time || status === 'confirmed') && !validDay(day)) errors.day = 'Выберите дату приёма.'
    if ((day || time || status === 'confirmed') && !validTime(time)) errors.time = 'Укажите время приёма.'
    if (Object.keys(errors).length) return { errors }

    const appointment = day ? { day, time } : null
    if (appointment && !closed(status)) {
      const newWindow = closed(current.status) ||
        current.appointment?.day !== day || current.appointment?.time !== time
      if (newWindow && new Date(day + 'T' + time) <= now) {
        return { errors: { time: 'Для нового назначения выберите время в будущем.' } }
      }
      if (isTaken(rows, day, time, id)) {
        return { errors: { time: 'Это время уже занято другой заявкой. Выберите другое окно.' } }
      }
    }
    const record = { ...current, status, note: note.trim(), appointment, revision: revision + 1 }
    rows[index] = record
    storage.setItem(STORAGE_KEY, JSON.stringify(rows))
    return { record }
  })
}

export function filterBookings(rows, status, term) {
  const query = term.trim().toLocaleLowerCase('ru')
  const phoneDigits = (value) => value.replace(/\D/g, '').replace(/^[78](?=\d{10}$)/, '')
  const digits = /^[+\d\s()\-]+$/.test(query) ? phoneDigits(query) : ''
  return rows.filter((row) => {
    if (status && row.status !== status) return false
    return [row.name, row.phone, row.service].some((value) => value.toLocaleLowerCase('ru').includes(query)) ||
      Boolean(digits && (row.phone.replace(/\D/g, '').includes(digits) || phoneDigits(row.phone).includes(digits)))
  })
}

export function clearBookings(storage) {
  return withLock(() => storage.removeItem(STORAGE_KEY))
}

export function recordStatus(record) {
  if (record.status && record.status !== 'new') {
    return statuses.find((item) => item.id === record.status)?.title || ''
  }
  if (record.mode === 'slot') return record.appointment === null ? 'Новая' : 'Окно занято в демо'
  if (record.mode === 'wish') return 'Ожидает согласования'
  return 'Ожидает звонка'
}
