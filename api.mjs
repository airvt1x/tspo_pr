import express from 'express'
import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, randomUUID, scrypt, scryptSync, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { services as initialServices } from './src/content.js'
import { hours, onLeave, sources, timesFor } from './src/visit.js'
import { calendarDays, validDay, validTime, slotTimes, loadBookings, saveBooking, updateBooking } from './src/booking-model.js'

// Уведомление не содержит данных пациента.
function notifyAdmin() {
  const { MEGAMED_TELEGRAM_TOKEN: token, MEGAMED_TELEGRAM_CHAT: chat } = process.env
  if (!token || !chat) return
  fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
    method:'POST', headers:{'Content-Type':'application/json'}, signal:AbortSignal.timeout(5000),
    body:JSON.stringify({chat_id:chat,text:'Новая заявка в Мега Мед. Откройте панель администратора.'})
  }).then(r => { if (!r.ok) console.warn('Telegram отклонил уведомление') })
    .catch(() => console.warn('Уведомление не доставлено'))
}
const derive = promisify(scrypt)
const defaultPath = fileURLToPath(new URL('./data/clinic.sqlite', import.meta.url))
const lifetime = 7 * 86400 * 1000
const cookie = 'mm_session'
const hash = (value) => createHash('sha256').update(value).digest('hex')
const text = (value, max = 200) => typeof value === 'string' && value.trim().length > 0 && value.length <= max
const validId = (value) => typeof value === 'string' && /^[a-z\d][a-z\d_-]{0,99}$/i.test(value)
const validLogin = (value) => text(value, 120) && /^[\p{L}\p{N}_.@+-]{3,120}$/u.test(value.trim())
const validPassword = (value) => typeof value === 'string' && value.length >= 8 && value.length <= 128
const initialDoctors = [
  { id: 'demo-therapist', name: 'Анна Волкова', specialty: 'Стоматолог-терапевт', bio: 'Демонстрационный профиль специалиста.' },
  { id: 'demo-orthopedist', name: 'Михаил Орлов', specialty: 'Стоматолог-ортопед', bio: 'Демонстрационный профиль специалиста.' },
]

function seed(db) {
  db.exec(`PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, login TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin','patient')), salt TEXT NOT NULL, digest BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS catalog (
      kind TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(kind,id)
    );
    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, revision INTEGER NOT NULL, slot TEXT UNIQUE, body TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS events (event TEXT PRIMARY KEY, count INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS bookings_owner ON bookings(owner);`)
  db.exec('BEGIN IMMEDIATE')
  try {
    if (db.prepare('PRAGMA user_version').get().user_version === 0) {
      const add = db.prepare('INSERT INTO catalog(kind,id,body) VALUES(?,?,?)')
      for (const service of initialServices) add.run('services', service.slug, JSON.stringify({ ...service, price: 'Уточняет администратор' }))
      for (const doctor of initialDoctors) add.run('doctors', doctor.id, JSON.stringify(doctor))
      const salt = randomBytes(16).toString('hex')
      const secret = process.env.MEGAMED_ADMIN_PASSWORD || 'MegaMed!2026'
      db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?)')
        .run(randomUUID(), 'admin', 'Администратор', 'admin', salt, scryptSync(secret, salt, 64))
      db.exec('PRAGMA user_version=1')
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

function fail(res, status, message) {
  return res.status(status).json({ error: message })
}
function bookingFail(res, status, key, message) {
  return res.status(status).json({ errors: { [key]: message } })
}
function requireUser(req, res, next) {
  return req.user ? next() : fail(res, 401, 'Войдите в личный кабинет.')
}
function requireAdmin(req, res, next) {
  if (!req.user) return fail(res, 401, 'Требуется вход администратора.')
  return req.user.role === 'admin' ? next() : fail(res, 403, 'Недостаточно прав.')
}
function publicRecord(record, admin) {
  if (admin) return record
  const { note, ...safe } = record
  return safe
}
function appointmentKey({ appointment, status, doctorId }) {
  if (!appointment || ['cancelled', 'completed'].includes(status)) return null
  return (doctorId || '') + '|' + appointment.day + 'T' + appointment.time
}
function historyEvent(action, record) {
  const labels = {
    created: 'Заявка создана', status: 'Изменён статус', rescheduled: 'Назначено новое время',
    updated: 'Заявка обновлена', cancelled: 'Заявка отменена', imported: 'Перенесена из локального демо',
  }
  return { at: new Date().toISOString(), action, text: labels[action], status: record.status, appointment: record.appointment }
}
// Уникальность времени и версию записи при сохранении проверяет SQLite.
function modelStorage(records) {
  return { getItem: () => JSON.stringify(records), setItem() {} }
}
function withHours(doctor) {
  const defaults = {
    'demo-therapist': ['10:00', '11:30', '14:00'],
    'demo-orthopedist': ['10:00', '14:00', '16:30'],
  }
  return { ...doctor, times: doctor.times ?? defaults[doctor.id] ?? slotTimes }
}

function cleanCatalog(kind, body, previous, id) {
  const base = { ...previous, ...body }
  if (kind === 'doctors') {
    if (!text(base.name, 100) || !text(base.specialty, 160) || typeof (base.bio ?? '') !== 'string' || (base.bio ?? '').length > 2500) return null
    const hours = withHours({ ...base, id }).times
    if (!Array.isArray(hours) || !hours.every(t => slotTimes.includes(t))) return null
    const week = base.week ?? Array(7).fill(null)
    if (!Array.isArray(week) || week.length !== 7 || !week.every(a => a === null ||
      (Array.isArray(a) && a.length <= slotTimes.length && a.every(t => slotTimes.includes(t))))) return null
    const { leaveStart = '', leaveEnd = '' } = base
    if ((leaveStart || leaveEnd) && (!validDay(leaveStart) || !validDay(leaveEnd) || leaveStart > leaveEnd)) return null
    return { id, dates: previous.dates || {}, week: week.map(a => a && slotTimes.filter(t => a.includes(t))), leaveStart, leaveEnd, times: slotTimes.filter(t => hours.includes(t)), name: base.name.trim(), specialty: base.specialty.trim(), bio: (base.bio || '').trim() }
  }
  if (!text(base.title, 160)) return null
  const result = { slug: id, title: base.title.trim() }
  const defaults = { category: 'Стоматология', summary: '', detail: '', price: 'Уточняет администратор' }
  for (const [field, fallback] of Object.entries(defaults)) {
    const value = base[field] ?? fallback
    if (typeof value !== 'string' || value.length > (field === 'detail' ? 5000 : 800)) return null
    result[field] = value.trim() || fallback
  }
  const questions = base.questions ?? []
  if (!Array.isArray(questions) || questions.length > 12 || !questions.every((q) => text(q, 300))) return null
  return { ...result, questions }
}

export function createApi(dbPath = defaultPath) {
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true })
  const db = new DatabaseSync(dbPath)
  seed(db)
  const router = express.Router()
  router.close = () => db.close()
  const catalog = (kind) => db.prepare('SELECT body FROM catalog WHERE kind=? ORDER BY rowid').all(kind).map(({ body }) => {
    const item = JSON.parse(body)
    return kind === 'doctors' ? withHours(item) : item
  })

  // Переносим старые записи на отдельные расписания врачей.
  db.exec('BEGIN IMMEDIATE')
  try {
    const doctors = catalog('doctors')
    const update = db.prepare('UPDATE bookings SET slot=?,body=? WHERE id=?')
    for (const { body } of db.prepare("SELECT body FROM bookings WHERE json_type(body,'$.doctorId') IS NULL").all()) {
      const row = JSON.parse(body)
      row.doctorId = doctors.find(d => d.name === row.doctor)?.id || ''
      update.run(appointmentKey(row), JSON.stringify(row), row.id)
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  router.hasDoctor = id => !!db.prepare("SELECT 1 FROM catalog WHERE kind='doctors' AND id=?").get(id)
  router.hasService = (slug) => !!db.prepare("SELECT 1 FROM catalog WHERE kind='services' AND id=?").get(slug)
  const getBooking = (id) => db.prepare('SELECT owner,body FROM bookings WHERE id=?').get(id)
  const adminUser = (req) => req.user?.role === 'admin'
  const owner = (req) => req.user ? 'user:' + req.user.id : req.sessionKey && 'guest:' + req.sessionKey
  const cookieOptions = (req) => ({ httpOnly: true, sameSite: 'strict', secure: req.secure, path: '/api' })
  function startSession(req, res, userId) {
    const token = randomBytes(32).toString('hex')
    const key = hash(token)
    db.prepare('DELETE FROM sessions WHERE expires <= ? OR token=?').run(Date.now(), req.sessionKey || '')
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(key, userId, Date.now() + lifetime)
    res.cookie(cookie, token, { ...cookieOptions(req), maxAge: lifetime })
    req.sessionKey = key
  }
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.get('origin')
      if (origin && origin !== req.protocol + '://' + req.get('host')) return fail(res, 403, 'Недопустимый источник запроса.')
      if (req.get('sec-fetch-site') === 'cross-site') return fail(res, 403, 'Недопустимый источник запроса.')
    }
    const token = req.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(cookie + '='))?.slice(cookie.length + 1)
    req.user = null
    if (token && /^[a-f0-9]{64}$/.test(token)) {
      const key = hash(token)
      const session = db.prepare(`SELECT u.id,u.login,u.name,u.role FROM sessions s LEFT JOIN users u ON u.id=s.user_id
        WHERE s.token=? AND s.expires>?`).get(key, Date.now())
      if (session) {
        req.sessionKey = key
        if (session.id) req.user = session
      }
    }
    next()
  })

  router.get('/session', (req, res) => res.json({ user: req.user }))
  const authWindows = new Map()
  router.post(['/login', '/register'], (req, res, next) => {
    const now = Date.now()
    for (const [ip, entry] of authWindows) if (entry.until <= now) authWindows.delete(ip)
    const ip = req.socket.remoteAddress
    const window = authWindows.get(ip) || { count: 0, until: now + 60_000 }
    if (++window.count > 30) return fail(res, 429, 'Слишком много попыток. Попробуйте через минуту.')
    authWindows.set(ip, window)
    next()
  })
  router.post('/register', async (req, res) => {
    const { login, name, password } = req.body || {}
    if (!validLogin(login) || !text(name, 100) || !validPassword(password)) {
      return fail(res, 400, 'Укажите имя, логин от 3 символов и пароль от 8 до 128 символов.')
    }
    const user = { id: randomUUID(), login: login.trim().toLowerCase(), name: name.trim(), role: 'patient' }
    const salt = randomBytes(16).toString('hex')
    const digest = await derive(password, salt, 64)
    const added = db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?) ON CONFLICT(login) DO NOTHING')
      .run(user.id, user.login, user.name, user.role, salt, digest)
    if (!added.changes) return fail(res, 409, 'Этот логин уже занят.')
    startSession(req, res, user.id)
    return res.status(201).json({ user })
  })
  const fakeSalt = randomBytes(16).toString('hex')
  router.post('/login', async (req, res) => {
    const { login, password } = req.body || {}
    if (!validLogin(login) || !validPassword(password)) return fail(res, 401, 'Проверьте логин и пароль.')
    const account = db.prepare('SELECT * FROM users WHERE login=?').get(login.trim().toLowerCase())
    const actual = await derive(password, account?.salt || fakeSalt, 64)
    if (!account || !timingSafeEqual(actual, account.digest)) return fail(res, 401, 'Проверьте логин и пароль.')
    startSession(req, res, account.id)
    const { id, role, name } = account
    return res.json({ user: { id, role, name, login: account.login } })
  })
  router.post('/logout', (req, res) => {
    if (req.sessionKey) db.prepare('DELETE FROM sessions WHERE token=?').run(req.sessionKey)
    res.clearCookie(cookie, cookieOptions(req))
    res.json({ ok: true })
  })
  router.post('/events', (req,res) => {
    const event = req.body?.event
    if (!['visit','services','form','phone'].includes(event)) return fail(res,400,'Неизвестное событие.')
    db.prepare('INSERT INTO events VALUES(?,1) ON CONFLICT(event) DO UPDATE SET count=count+1').run(event)
    res.json({ok:true})
  })
  router.get('/events', requireAdmin, (req,res) => {
    res.json(Object.fromEntries(db.prepare('SELECT * FROM events').all().map(r => [r.event,r.count])))
  })
  router.get('/catalog', (req, res) => res.json({ services: catalog('services'), doctors: catalog('doctors') }))
  for (const [kind, field] of [['services', 'slug'], ['doctors', 'id']]) {
    router.post('/' + kind, requireAdmin, (req, res) => {
      const body = req.body || {}
      const editing = body[field] != null && body[field] !== ''
      const id = editing ? body[field] : randomUUID()
      if (!validId(id)) return fail(res, 400, 'Проверьте идентификатор.')
      const previous = db.prepare('SELECT body FROM catalog WHERE kind=? AND id=?').get(kind, id)
      if (editing && !previous) return fail(res, 404, 'Запись не найдена.')
      const item = cleanCatalog(kind, body, previous ? JSON.parse(previous.body) : {}, id)
      if (!item) return fail(res, 400, 'Проверьте поля карточки.')
      db.prepare('INSERT INTO catalog VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body').run(kind, id, JSON.stringify(item))
      res.status(editing ? 200 : 201).json(item)
    })
    router.delete('/' + kind + '/:id', requireAdmin, (req, res) => {
      if (kind === 'doctors' && db.prepare("SELECT 1 FROM bookings WHERE slot IS NOT NULL AND json_extract(body,'$.doctorId')=?").get(req.params.id)) {
        return fail(res, 409, 'Сначала перенесите активные приёмы врача.')
      }
      const result = db.prepare('DELETE FROM catalog WHERE kind=? AND id=?').run(kind, req.params.id)
      return result.changes ? res.json({ ok: true }) : fail(res, 404, 'Запись не найдена.')
    })
  }
  router.get('/slots', (req, res) => {
    const rows = db.prepare('SELECT body FROM bookings WHERE slot IS NOT NULL').all()
    res.json(rows.map(({ body }) => { const { appointment, status, doctorId } = JSON.parse(body); return { appointment, status, doctorId } }))
  })
  router.get('/bookings', requireUser, (req, res) => {
    const rows = adminUser(req) ? db.prepare('SELECT body FROM bookings ORDER BY rowid DESC').all() :
      db.prepare('SELECT body FROM bookings WHERE owner=? ORDER BY rowid DESC').all(owner(req))
    res.json(rows.map(({ body }) => publicRecord(JSON.parse(body), adminUser(req))))
  })
  // Запись без назначенного врача временно закрывает это время у всех специалистов.
  const occupied = db.prepare('SELECT 1 FROM bookings WHERE slot IN (?,?) AND id<>?')
  function busy(doctorId, day, time, id) {
    const suffix = '|' + day + 'T' + time
    return occupied.get(doctorId + suffix, suffix, id)
  }
  router.patch('/doctors/:id/hours', requireAdmin, (req, res) => {
    const { day, action, time } = req.body || {}
    const days = calendarDays()
    if (!days.includes(day) || !['add','remove','reset','close'].includes(action) ||
        (['add','remove'].includes(action) && !validTime(time))) {
      return fail(res, 400, 'Выберите дату в пределах месяца и время в формате ЧЧ:ММ.')
    }
    const row = db.prepare("SELECT body FROM catalog WHERE kind='doctors' AND id=?").get(req.params.id)
    if (!row) return fail(res, 404, 'Врач не найден.')
    const doctor = withHours(JSON.parse(row.body))
    if (action !== 'reset' && onLeave(doctor, day)) return fail(res, 409, 'В этот день врач в отпуске.')
    const current = hours(doctor, day)
    if (action === 'add' || action === 'remove') {
      if (busy(doctor.id, day, time, '')) return fail(res, 409, 'Это время уже занято пациентом.')
      if (action === 'add' && current.includes(time)) return fail(res, 409, 'Это время уже есть в расписании.')
      if (action === 'remove' && !current.includes(time)) return fail(res, 409, 'Это время уже удалено.')
    }
    // Пустой список закрывает запись на выбранную дату.
    const dates = Object.fromEntries(Object.entries(doctor.dates || {}).filter(([date]) => date >= days[0]))
    if (action === 'reset') delete dates[day]
    if (action === 'close') dates[day] = []
    if (action === 'add') dates[day] = [...current, time].sort()
    if (action === 'remove') dates[day] = current.filter(t => t !== time)
    const saved = db.prepare("UPDATE catalog SET body=? WHERE kind='doctors' AND id=? AND body=?")
      .run(JSON.stringify({...doctor, dates}), doctor.id, row.body)
    if (!saved.changes) return fail(res, 409, 'График изменился. Повторите действие.')
    res.json({ dates })
  })
  function existing(req, res, row) {
    if (!owner(req) || row.owner !== owner(req)) return bookingFail(res, 409, 'record', 'Выберите новый идентификатор заявки.')
    return res.json({ record: publicRecord(JSON.parse(row.body), adminUser(req)) })
  }
  router.post('/bookings', async (req, res) => {
    const { draft, id } = req.body || {}
    if (!validId(id) || !draft || typeof draft !== 'object') return bookingFail(res, 400, 'record', 'Некорректная заявка.')
    const prior = getBooking(id)
    if (prior) return existing(req, res, prior)
    if (!text(draft.service, 160)) return bookingFail(res, 400, 'service', 'Выберите услугу.')
    if (draft.mode === 'call' && draft.name == null) draft.name = 'Обратный звонок'
    if (!text(draft.name, 100)) return bookingFail(res, 400, 'name', 'Укажите имя.')
    if (!text(draft.phone, 40)) return bookingFail(res, 400, 'phone', 'Укажите телефон.')
    const service = catalog('services').find((s) => s.title === draft.service || s.slug === draft.service)
    if (!service && draft.service !== 'Помогите выбрать услугу') return bookingFail(res, 400, 'service', 'Выберите актуальную услугу.')
    const doctors = catalog('doctors')
    let doctor = doctors.find(d => d.id === draft.doctor) || doctors.find(d => d.name === draft.doctor)
    if (draft.doctor && !doctor) return bookingFail(res, 400, 'doctor', 'Выберите доступного врача.')
    const callback = draft.callback || ''
    if (callback && (draft.mode !== 'call' || typeof callback !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(callback))) {
      return bookingFail(res,400,'callback','Укажите удобное время звонка.')
    }
    const source = sources.includes(draft.source) ? draft.source : 'Форма'
    if (draft.quote != null) return bookingFail(res,409,'quote','Расчёт отключён. Обновите страницу и закажите звонок.')
    const teeth = draft.teeth ?? []
    if (!Array.isArray(teeth) || teeth.length > 32 || !teeth.every((n) => typeof n === 'string' && /^[1-4][1-8]$/.test(n))) {
      return bookingFail(res, 400, 'teeth', 'Проверьте выбранные зубы.')
    }
    if (!req.user && !req.sessionKey) startSession(req, res, null)
    const data = { ...draft, service: service?.title || draft.service }
    const now = new Date()
    const offered = draft.mode === 'slot' && validDay(draft.day) ? timesFor(doctors, doctor?.id, draft.day) : []
    if (draft.mode === 'slot' && calendarDays(now).includes(draft.day) && validTime(draft.time) && !offered.includes(draft.time)) {
      return bookingFail(res, 409, 'time', 'Это время недоступно. Выберите другое окно.')
    }
    const result = await saveBooking(modelStorage([]), data, id, now, offered)
    if (result.errors) return res.status(422).json(result)
    if (draft.mode === 'slot') {
      doctor = (doctor ? [doctor] : doctors).find(d =>
        hours(d, draft.day).includes(draft.time) && !busy(d.id, draft.day, draft.time, id))
      if (!doctor) return bookingFail(res, 409, 'time', 'Это время недоступно. Выберите другое окно.')
    }
    const askPrice = draft.mode === 'call' && (draft.askPrice === true || source === 'Уточнить стоимость')
    const record = { ...result.record, source, callback, askPrice, doctorId: doctor?.id || '', doctor: doctor?.name || '', teeth: [...new Set(teeth)] }
    record.history = [historyEvent('created', record)]
    const added = db.prepare('INSERT INTO bookings VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING')
      .run(id, owner(req), record.revision, appointmentKey(record), JSON.stringify(record))
    if (!added.changes) {
      const raced = getBooking(id)
      if (raced) return existing(req, res, raced)
      return bookingFail(res, 409, 'time', 'Это время уже занято.')
    }
    notifyAdmin()
    res.status(201).json({ record: publicRecord(record, adminUser(req)) })
  })
  async function changeBooking(req, res, patientCancel) {
    const row = getBooking(req.params.id)
    if (!row || (patientCancel && row.owner !== owner(req))) return bookingFail(res, 404, 'record', 'Заявка не найдена.')
    const before = JSON.parse(row.body)
    if (patientCancel && ['completed', 'cancelled'].includes(before.status)) return bookingFail(res, 409, 'record', 'Эта заявка уже закрыта.')
    const { revision } = req.body || {}
    const changes = patientCancel ? {
      status: 'cancelled', day: before.appointment?.day || '', time: before.appointment?.time || '', note: before.note,
    } : req.body?.changes
    if (!Number.isSafeInteger(revision) || !changes || typeof changes !== 'object') return bookingFail(res, 400, 'record', 'Проверьте изменения.')
    const result = await updateBooking(modelStorage([before]), before.id, revision, changes)
    if (result.errors) return res.status(result.errors.record || result.errors.time ? 409 : 422).json(result)
    const record = result.record
    if (!patientCancel) {
      const doctors = catalog('doctors')
      const requested = changes.doctorId ?? before.doctorId
      let doctor = doctors.find(d => d.id === requested)
      if (requested && !doctor && requested !== before.doctorId) return bookingFail(res, 400, 'doctor', 'Врач не найден.')
      if (appointmentKey(record)) {
        const { day, time } = record.appointment
        // Администратор может согласовать время вне обычного графика.
        if (!requested) doctor = doctors.find(d => !busy(d.id, day, time, before.id))
        if (!doctor || busy(doctor.id, day, time, before.id)) return bookingFail(res, 409, 'time', 'Врач недоступен. Выберите другого врача или время.')
      }
      if (doctor || requested !== before.doctorId) {
        record.doctorId = doctor?.id || ''
        record.doctor = doctor?.name || ''
      }
    }
    const timeChanged = before.appointment?.day !== record.appointment?.day || before.appointment?.time !== record.appointment?.time
    let action = 'updated'
    if (record.status === 'cancelled' && before.status !== record.status) action = 'cancelled'
    else if (timeChanged) action = 'rescheduled'
    else if (before.status !== record.status) action = 'status'
    record.history = [...(before.history || []), historyEvent(action, record)]
    const saved = db.prepare('UPDATE OR IGNORE bookings SET revision=?,slot=?,body=? WHERE id=? AND revision=?')
      .run(record.revision, appointmentKey(record), JSON.stringify(record), record.id, revision)
    if (!saved.changes) return bookingFail(res, 409, 'record', 'Расписание изменилось. Обновите заявку.')
    return res.json({ record: publicRecord(record, adminUser(req)) })
  }
  router.patch('/bookings/:id', requireAdmin, (req, res) => changeBooking(req, res, false))
  router.post('/bookings/:id/cancel', requireUser, (req, res) => changeBooking(req, res, true))
  router.post('/import', requireAdmin, (req, res) => {
    const records = req.body?.records
    if (!Array.isArray(records) || records.length > 2000) return fail(res, 400, 'Передайте до 2000 заявок за раз.')
    let batch
    try { batch = loadBookings(modelStorage(records)) } catch { return fail(res, 400, 'Некорректный формат локальных заявок.') }
    if (batch.some((r) => !validId(r.id) || !text(r.name, 100) || !text(r.phone, 40) || !text(r.service, 160) ||
      !Number.isFinite(Date.parse(r.created)) || r.note.length > 2000)) return fail(res, 400, 'Проверьте данные локальных заявок.')
    let imported = 0
    db.exec('BEGIN IMMEDIATE')
    try {
      for (const r of [...batch].reverse()) {
        if (getBooking(r.id)) continue
        const { id, name, phone, service, mode, created, status, revision, note, appointment } = r
        const record = { id, name, phone, service, mode, created, status, revision, note, appointment, doctorId: '', doctor: '', teeth: [] }
        if (mode !== 'call') { record.day = r.day; record.time = r.time }
        record.history = [historyEvent('imported', record)]
        if (appointmentKey(record)) {
          const doctor = catalog('doctors').find(d => d.id === r.doctorId || d.name === r.doctor)
          if (doctor) {
            record.doctorId = doctor.id
            record.doctor = doctor.name
          }
          if (doctor ? busy(doctor.id, appointment.day, appointment.time, id) :
              db.prepare('SELECT 1 FROM bookings WHERE slot LIKE ?').get('%' + appointmentKey(record))) {
            db.exec('ROLLBACK')
            return fail(res, 409, 'В импортируемых заявках есть занятое окно.')
          }
        }
        const inserted = db.prepare('INSERT INTO bookings VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING')
          .run(id, 'legacy', revision, appointmentKey(record), JSON.stringify(record))
        if (!inserted.changes) {
          db.exec('ROLLBACK')
          return fail(res, 409, 'В импортируемых заявках есть занятое окно. Согласуйте время и повторите импорт.')
        }
        imported++
      }
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
    res.json({ imported, skipped: batch.length - imported })
  })
  router.delete('/bookings', requireAdmin, (req, res) => {
    db.prepare('DELETE FROM bookings').run()
    res.json({ ok: true })
  })
  router.use((req, res) => fail(res, 404, 'Метод API не найден.'))
  router.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    console.error('Ошибка API:', err.code || err.name)
    return fail(res, 500, 'Сервер не смог завершить операцию.')
  })
  return router
}
