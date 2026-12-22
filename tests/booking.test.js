import test from 'node:test'
import assert from 'node:assert/strict'
import {
  STORAGE_KEY, calendarDays, clearBookings, isTaken, loadBookings,
  recordStatus, saveBooking, validateDraft, updateBooking, filterBookings,
} from '../src/booking-model.js'

const now = new Date(2026, 11, 7, 10)
const call = {
  mode: 'call', service: 'Отбеливание', name: 'Тестовый пациент', phone: '+7 (000) 000-00-00',
}
const wish = { ...call, mode: 'wish', day: '2026-12-08', time: '10:00' }
const slot = { ...wish, mode: 'slot' }

function memoryStorage() {
  const contents = new Map()
  return {
    getItem: (key) => contents.get(key) ?? null,
    setItem: (key, value) => contents.set(key, value),
    removeItem: (key) => contents.delete(key),
  }
}

test('online booking runs from tomorrow through the same date next month in Moscow', () => {
  const days = calendarDays(new Date('2026-12-30T20:55:00Z'))
  assert.deepEqual(days.slice(0,3), ['2026-12-31','2027-01-01','2027-01-02'])
  assert.equal(days.length,31)
  assert.equal(days.at(-1),'2027-01-30')
  assert.equal(calendarDays(new Date('2026-12-30T21:00:00Z'))[0],'2027-01-01')
  assert.deepEqual(validateDraft({...slot,day:'2027-01-07'},now),{})
  assert.ok(validateDraft({...slot,day:'2027-01-08'},now).time)
})

test('short months and leap years clamp the last bookable day', () => {
  for (const [start, end] of [['2027-01-31','2027-02-28'],['2028-01-31','2028-02-29'],
    ['2027-03-31','2027-04-30'],['2028-02-29','2028-03-29']]) {
    const days = calendarDays(new Date(start+'T12:00:00Z'))
    assert.equal(days.at(-1),end)
    assert.equal(new Set(days).size,days.length)
  }
})

test('callback validates required fields and accepts common Russian phone formats', () => {
  assert.deepEqual(Object.keys(validateDraft({ ...call, name: ' ', phone: '', service: '' }, now)).sort(), ['name', 'phone', 'service'])
  for (const phone of ['+7 (000) 000-00-00', '8 000 000 00 00', '9001112233']) {
    assert.deepEqual(validateDraft({ ...call, phone }, now), {})
  }
  for (const phone of ['один', '000', '++7 (000) 000-00-00', '123456789012']) {
    assert.ok(validateDraft({ ...call, phone }, now).phone)
  }
})

test('a contact request preserves only its own fields even after switching modes', async () => {
  const storage = memoryStorage()
  const { record } = await saveBooking(storage, { ...call, day: slot.day, time: slot.time }, 'id1', now)
  assert.equal(recordStatus(record), 'Ожидает звонка')
  assert.equal(record.day, undefined)
  assert.deepEqual(loadBookings(storage), [record])
})

test('a preferred time is stored as a request and never reserves a demo slot', async () => {
  const storage = memoryStorage()
  const { record } = await saveBooking(storage, wish, 'visit-wish', now)
  assert.equal(recordStatus(record), 'Ожидает согласования')
  assert.equal(isTaken(loadBookings(storage), wish.day, wish.time), false)
  assert.ok((await saveBooking(storage, slot, 'reserve', now)).record)
})

test('rejects invalid dates, impossible or past times and invalid modes', () => {
  for (const day of ['', '2026-12-06', '2026-02-31']) assert.ok(validateDraft({ ...wish, day }, now).day)
  for (const time of ['', '24:00', '10:90']) assert.ok(validateDraft({ ...wish, time }, now).time)
  assert.ok(validateDraft({ ...wish, day: '2026-12-07', time: '09:59' }, now).time)
  assert.deepEqual(validateDraft({ ...wish, day: '2026-12-07', time: '10:01' }, now), {})
  assert.ok(validateDraft({ ...call, mode: 'unknown' }, now).mode)
})

test('only an offered schedule slot can be reserved', async () => {
  const storage = memoryStorage()
  for (const invalid of [{ day: '2026-12-07' }, { day: '2027-01-08' }, { time: '14:45' }]) {
    const result = await saveBooking(storage, { ...slot, ...invalid }, 'slot1', now)
    assert.ok(result.errors.time)
  }
  assert.deepEqual(loadBookings(storage), [])
})

test('a retry of the same request is idempotent and a conflicting request is rejected', async () => {
  const storage = memoryStorage()
  const results = await Promise.all([
    saveBooking(storage, slot, 'slot1', now), saveBooking(storage, slot, 'slot1', now),
    saveBooking(storage, slot, 'slot2', now),
  ])
  assert.equal(recordStatus(results[0].record), 'Окно занято в демо')
  assert.deepEqual(results[1].record, results[0].record)
  assert.ok(results[2].errors.time)
  assert.equal(loadBookings(storage).length, 1)
  assert.equal(isTaken(loadBookings(storage), slot.day, slot.time), true)
  assert.ok((await saveBooking(storage, { ...slot, time: '11:30' }, 'slot2', now)).record)
})

test('a failed write does not create a request and can be retried', async () => {
  const storage = memoryStorage()
  const write = storage.setItem
  storage.setItem = () => { throw new Error('Storage quota exceeded') }
  await assert.rejects(saveBooking(storage, slot, 'slot1', now), /quota/)
  assert.deepEqual(loadBookings(storage), [])
  storage.setItem = write
  assert.ok((await saveBooking(storage, slot, 'slot1', now)).record)
})

test('malformed storage survives a failed save and an explicit reset unlocks all slots', async () => {
  const storage = memoryStorage()
  storage.setItem('keep', 'untouched')
  storage.setItem(STORAGE_KEY, 'malformed')
  await assert.rejects(saveBooking(storage, slot, 'slot1', now))
  assert.equal(storage.getItem(STORAGE_KEY), 'malformed')
  await clearBookings(storage)
  await saveBooking(storage, slot, 'slot1', now)
  await clearBookings(storage)
  assert.deepEqual(loadBookings(storage), [])
  assert.equal(storage.getItem('keep'), 'untouched')
  assert.ok((await saveBooking(storage, slot, 'slot2', now)).record)
})

const assigned = { status: 'confirmed', day: slot.day, time: slot.time, note: 'Согласовано по телефону' }

test('legacy schedules migrate without converting wishes into reservations or writing on read', async () => {
  const storage = memoryStorage()
  const records = [call, wish, slot].map((draft, index) => ({ ...draft, id: 'legacy' + index, created: now.toISOString() }))
  const original = JSON.stringify(records)
  storage.setItem(STORAGE_KEY, original)
  const [callback, requested, reserved] = loadBookings(storage)
  assert.equal(storage.getItem(STORAGE_KEY), original)
  assert.equal(callback.status, 'new')
  assert.equal(requested.appointment, null)
  assert.deepEqual(reserved.appointment, { day: slot.day, time: slot.time })
  const { record } = await updateBooking(storage, requested.id, 0, { ...assigned, time: '14:00' }, now)
  assert.equal(record.time, wish.time)
  assert.equal(record.appointment.time, '14:00')
  assert.equal(record.revision, 1)
  assert.equal(loadBookings(storage).length, 3)
})

test('any booking mode can be confirmed, moved, cancelled and retained in the list', async () => {
  for (const draft of [call, wish, slot]) {
    const storage = memoryStorage()
    await saveBooking(storage, draft, 'visit', now)
    const confirmed = await updateBooking(storage, 'visit', 0, assigned, now)
    assert.equal(recordStatus(confirmed.record), 'Подтверждена')
    assert.ok(isTaken(loadBookings(storage), slot.day, slot.time))
    const moved = await updateBooking(storage, 'visit', 1, { ...assigned, time: '11:30' }, now)
    assert.ok(moved.record)
    assert.equal(isTaken(loadBookings(storage), slot.day, slot.time), false)
    assert.ok(isTaken(loadBookings(storage), slot.day, '11:30'))
    const closed = await updateBooking(storage, 'visit', 2, { ...assigned, time: '11:30', status: 'cancelled' }, now)
    assert.equal(recordStatus(closed.record), 'Отменена')
    assert.equal(closed.record.note, assigned.note)
    assert.equal(isTaken(loadBookings(storage), slot.day, '11:30'), false)
    assert.equal(loadBookings(storage).length, 1)
  }
})

test('saves workflow and note for unscheduled callbacks and completed appointments', async () => {
  const storage = memoryStorage()
  await saveBooking(storage, call, 'visit', now)
  const ongoing = await updateBooking(storage, 'visit', 0, { status: 'in_progress', day: '', time: '', note: 'Перезвонить' }, now)
  assert.equal(recordStatus(ongoing.record), 'В работе')
  assert.equal(ongoing.record.appointment, null)
  await updateBooking(storage, 'visit', 1, assigned, now)
  const finished = await updateBooking(storage, 'visit', 2, { ...assigned, status: 'completed', note: 'Приём завершён' }, now)
  assert.equal(recordStatus(finished.record), 'Завершена')
  assert.equal(loadBookings(storage)[0].note, 'Приём завершён')
})

test('a conflicting move or failed write preserves the previous window and revision', async () => {
  const storage = memoryStorage()
  await saveBooking(storage, slot, 'current', now)
  await saveBooking(storage, { ...slot, time: '11:30' }, 'second', now)
  const result = await updateBooking(storage, 'current', 0, { ...assigned, time: '11:30' }, now)
  assert.ok(result.errors.time)
  const stored = loadBookings(storage).find((row) => row.id === 'current')
  assert.equal(stored.revision, 0)
  assert.equal(stored.appointment.time, slot.time)
  storage.setItem = () => { throw new Error('Storage quota exceeded') }
  await assert.rejects(updateBooking(storage, 'current', 0, { ...assigned, time: '16:30' }, now))
  assert.deepEqual(loadBookings(storage).find((row) => row.id === 'current'), stored)
})

test('stale edits and edits to deleted records cannot overwrite a more recent state', async () => {
  const storage = memoryStorage()
  await saveBooking(storage, call, 'visit', now)
  const [first, stale] = await Promise.all([
    updateBooking(storage, 'visit', 0, assigned, now),
    updateBooking(storage, 'visit', 0, { ...assigned, note: 'другая вкладка' }, now),
  ])
  assert.ok(first.record)
  assert.ok(stale.errors.record)
  assert.equal(loadBookings(storage)[0].note, assigned.note)
  await clearBookings(storage)
  assert.ok((await updateBooking(storage, 'visit', 1, assigned, now)).errors.record)
})

test('simultaneous admin and patient bookings reserve a given window only once', async () => {
  const storage = memoryStorage()
  await saveBooking(storage, call, 'callback', now)
  const results = await Promise.all([
    updateBooking(storage, 'callback', 0, assigned, now),
    saveBooking(storage, slot, 'new-slot', now),
  ])
  assert.equal(results.filter((result) => result.record).length, 1)
  assert.equal(results.filter((result) => result.errors?.time).length, 1)
})

test('invalid workflow changes are rejected without saving', async () => {
  const storage = memoryStorage()
  await saveBooking(storage, call, 'visit', now)
  for (const fields of [
    { status: 'typo' }, { day: '' }, { time: '' }, { day: '2026-02-31' },
    { day: '2026-12-07', time: '09:59' }, { note: 'a'.repeat(2001) },
  ]) {
    assert.ok((await updateBooking(storage, 'visit', 0, { ...assigned, ...fields }, now)).errors)
  }
  assert.equal(loadBookings(storage)[0].revision, 0)
})

test('search combines status with name, service and normalized phone number', async () => {
  const storage = memoryStorage()
  await saveBooking(storage, { ...call, name: 'Ирина', phone: '+7 (999) 555-22-11' }, 'first', now)
  await updateBooking(storage, 'first', 0, assigned, now)
  await saveBooking(storage, call, 'second', now)
  const rows = loadBookings(storage)
  assert.deepEqual(filterBookings(rows, 'confirmed', 'ИРИ').map((row) => row.id), ['first'])
  assert.deepEqual(filterBookings(rows, '', '99955522').map((row) => row.id), ['first'])
  assert.deepEqual(filterBookings(rows, '', '8 (999) 555-22-11').map((row) => row.id), ['first'])
  assert.equal(filterBookings(rows, 'cancelled', 'Ирина').length, 0)
  assert.equal(filterBookings(rows, '', 'отбел').length, 2)
})
