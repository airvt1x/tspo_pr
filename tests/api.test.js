import assert from 'node:assert/strict'
import test from 'node:test'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import express from 'express'
import { createApi } from '../api.mjs'
import { calendarDays } from '../src/booking-model.js'

async function fixture(t, dbPath = ':memory:') {
  const api = createApi(dbPath)
  const app = express()
  app.use('/api', express.json({ limit: '1mb' }), api)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  let closed = false
  async function close() {
    if (closed) return
    closed = true
    await new Promise((resolve) => server.close(resolve))
    api.close()
  }
  t.after(close)
  function client() {
    let cookie
    return async (method, path, body, headers = {}) => {
      const request = await fetch(origin + '/api' + path, {
        method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const setCookie = request.headers.get('set-cookie')
      if (setCookie) cookie = setCookie.split(';')[0]
      return { status: request.status, body: await request.json(), setCookie }
    }
  }
  return { client, close, api }
}
const adminCredentials = { login: 'admin', password: process.env.MEGAMED_ADMIN_PASSWORD || 'MegaMed!2026' }
const person = { name: 'Тестовый пациент', login: 'patient-1', password: 'TestOnly-876' }
const draft = { mode: 'call', service: 'therapy', name: 'Тест', phone: '+7 (000) 000-00-00' }

test('registers patients, isolates roles, rotates login cookies and invalidates logout', async (t) => {
  const f = await fixture(t)
  const patient = f.client()
  assert.equal((await patient('GET', '/session')).body.user, null)
  assert.equal((await patient('GET', '/bookings')).status, 401)
  const reg = await patient('POST', '/register', { ...person, role: 'admin' })
  assert.equal(reg.body.user.role, 'patient')
  assert.match(reg.setCookie, /HttpOnly/i)
  assert.match(reg.setCookie, /SameSite=Strict/i)
  assert.equal((await patient('POST', '/register', person)).status, 409)
  assert.equal((await patient('POST', '/doctors', { name: 'Тест', specialty: 'Терапия' })).status, 403)
  assert.equal((await patient('POST', '/logout', {}, { Origin: 'https://other.invalid' })).status, 403)
  assert.equal((await patient('GET', '/session')).body.user.name, person.name)
  await patient('POST', '/logout', {})
  assert.equal((await patient('GET', '/session', undefined, { Cookie: reg.setCookie.split(';')[0] })).body.user, null)
  assert.equal((await patient('POST', '/login', { login: person.login, password: 'incorrect' })).status, 401)
  const login = await patient('POST', '/login', { login: person.login.toUpperCase(), password: person.password })
  assert.equal(login.body.user.id, reg.body.user.id)
  assert.notEqual(login.setCookie, reg.setCookie)
})

test('catalog supports create, edit, deep link lookup and deletion after restarting SQLite', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'megamed-api-'))
  const path = join(root, 'nested', 'clinic.sqlite')
  const f = await fixture(t, path)
  const admin = f.client()
  const login = await admin('POST', '/login', adminCredentials)
  assert.equal(login.body.user.role, 'admin')
  assert.equal(f.api.hasService('therapy'), true)
  const before = (await admin('GET', '/catalog')).body
  assert.equal(before.services.length, 4)
  assert.ok(before.doctors.length >= 1)
  const created = await admin('POST', '/services', { title: 'Пробная услуга', price: '2 000 ₽' })
  const doctor = await admin('POST', '/doctors', { name: 'Демо', specialty: 'Терапия', bio: 'Учебный пример' })
  assert.equal(created.status, 201)
  assert.equal(doctor.status, 201)
  assert.equal(f.api.hasService(created.body.slug), true)
  assert.equal((await admin('POST', '/services', { slug: created.body.slug, price: '3 000 ₽' })).body.title, 'Пробная услуга')
  assert.equal((await admin('POST', '/doctors', { id: doctor.body.id, specialty: 'Ортопедия' })).body.bio, 'Учебный пример')
  await admin('DELETE', '/services/therapy')
  await f.close()
  const reopened = await fixture(t, path)
  const restored = reopened.client()
  const cat = (await restored('GET', '/catalog')).body
  assert.equal(cat.services.find((s) => s.slug === created.body.slug).price, '3 000 ₽')
  assert.equal(cat.doctors.find((d) => d.id === doctor.body.id).specialty, 'Ортопедия')
  assert.equal(reopened.api.hasService('therapy'), false)
  const authCookie = { Cookie: login.setCookie.split(';')[0] }
  assert.equal((await restored('DELETE', '/doctors/' + doctor.body.id, undefined, authCookie)).status, 200)
  assert.equal((await restored('DELETE', '/services/' + created.body.slug, undefined, authCookie)).status, 200)
  assert.equal(reopened.api.hasService(created.body.slug), false)
  await reopened.close()
  await rm(root, { recursive: true })
})

test('bookings preserve doctor and teeth, enforce ownership and redact notes and slot metadata', async (t) => {
  const f = await fixture(t)
  const patient = f.client()
  const stranger = f.client()
  const admin = f.client()
  await patient('POST', '/register', person)
  await stranger('POST', '/register', { ...person, login: 'patient-2' })
  await admin('POST', '/login', adminCredentials)
  const request = { id: 'my-request', draft: { ...draft, doctor: 'demo-therapist', teeth: ['11', '26', '26'] } }
  const created = await patient('POST', '/bookings', request)
  assert.equal(created.status, 201)
  assert.equal(created.body.record.doctor, 'Анна Волкова')
  assert.deepEqual(created.body.record.teeth, ['11', '26'])
  assert.equal((await patient('POST', '/bookings', request)).status, 200)
  assert.equal((await stranger('POST', '/bookings', request)).status, 409)
  assert.equal((await stranger('POST', '/bookings/my-request/cancel', { revision: 0 })).status, 404)
  assert.deepEqual((await stranger('GET', '/bookings')).body, [])
  assert.equal((await patient('PATCH', '/bookings/my-request', {})).status, 403)
  const day = calendarDays()[0]
  const changes = { status: 'confirmed', day, time: '10:00', note: 'Служебная заметка' }
  const confirmed = await admin('PATCH', '/bookings/my-request', { revision: 0, changes })
  assert.equal(confirmed.body.record.note, changes.note)
  assert.equal(confirmed.body.record.history.length, 2)
  assert.equal((await admin('PATCH', '/bookings/my-request', { revision: 0, changes })).status, 409)
  const own = (await patient('GET', '/bookings')).body
  assert.equal(own.length, 1)
  assert.equal(own[0].note, undefined)
  assert.ok(!JSON.stringify(own).includes(changes.note))
  assert.deepEqual((await stranger('GET', '/slots')).body, [{ doctorId: 'demo-therapist', status: 'confirmed', appointment: { day, time: '10:00' } }])
  const cancellation = await patient('POST', '/bookings/my-request/cancel', { revision: 1 })
  assert.equal(cancellation.body.record.status, 'cancelled')
  assert.equal(cancellation.body.record.history.at(-1).action, 'cancelled')
  assert.deepEqual((await patient('GET', '/slots')).body, [])
  assert.equal((await stranger('DELETE', '/bookings')).status, 403)
  assert.equal((await admin('DELETE', '/bookings')).status, 200)
  assert.deepEqual((await patient('GET', '/bookings')).body, [])
})

test('guest idempotency, invalid payloads and conflicting slots are safe', async (t) => {
  const f = await fixture(t)
  const guest = f.client()
  const other = f.client()
  const request = { id: 'guest-slot', draft: { ...draft, mode: 'slot', day: calendarDays()[0], time: '11:30' } }
  for (const fields of [{ teeth: ['99'] }, { doctor: 'missing' }, { service: {} }, { phone: null }]) {
    assert.ok((await guest('POST', '/bookings', { ...request, draft: { ...request.draft, ...fields } })).body.errors)
  }
  assert.equal((await guest('POST', '/bookings', request)).status, 201)
  assert.equal((await guest('POST', '/bookings', request)).status, 200)
  assert.equal((await other('POST', '/bookings', request)).body.record, undefined)
  assert.ok((await other('POST', '/bookings', { ...request, id: 'second' })).body.errors.time)
  assert.equal((await guest('GET', '/bookings')).status, 401)
})

test('legacy import is admin-only, idempotent and rolls the entire batch back on slot conflict', async (t) => {
  const f = await fixture(t)
  const admin = f.client()
  const day = calendarDays()[0]
  const record = { ...draft, mode: 'slot', id: 'legacy', day, time: '14:00', created: new Date().toISOString() }
  const payload = { records: [record] }
  assert.equal((await admin('POST', '/import', payload)).status, 401)
  await admin('POST', '/login', adminCredentials)
  assert.deepEqual((await admin('POST', '/import', payload)).body, { imported: 1, skipped: 0 })
  assert.deepEqual((await admin('POST', '/import', payload)).body, { imported: 0, skipped: 1 })
  const conflict = await admin('POST', '/import', { records: [{ ...record, id: 'busy' }, { ...record, id: 'otherwise-ok', time: '10:00' }] })
  assert.equal(conflict.status, 409)
  const rows = (await admin('GET', '/bookings')).body
  assert.deepEqual(rows.map((r) => r.id), ['legacy'])
  assert.equal(rows[0].history[0].action, 'imported')
})

test('doctor hours, concurrent visits, reassignment, cancellation and stable IDs', async t => {
  const f = await fixture(t)
  const guest = f.client(), admin = f.client()
  await admin('POST', '/login', adminCredentials)
  const day = calendarDays()[0]
  const a = 'demo-therapist', b = 'demo-orthopedist'
  const book = (id, doctor, time = '10:00') => guest('POST', '/bookings', {
    id, draft: { ...draft, mode: 'slot', day, time, doctor }
  })
  assert.equal((await book('outside', b, '11:30')).status, 409)
  const results = await Promise.all([book('one', a), book('two', b)])
  assert.deepEqual(results.map(r => r.status), [201, 201])
  assert.equal((await book('double', a)).status, 409)
  assert.equal((await book('full', '')).status, 409)
  const change = (id, doctorId, status) => admin('PATCH', '/bookings/' + id, {
    revision: 0, changes: { day, time: '10:00', status, doctorId, note: '' }
  })
  assert.equal((await change('two', a, 'confirmed')).status, 409)
  assert.equal((await change('one', a, 'cancelled')).status, 200)
  assert.equal((await change('two', a, 'confirmed')).body.record.doctorId, a)
  assert.equal((await book('auto', '')).body.record.doctorId, b)
  assert.equal((await admin('DELETE', '/doctors/' + a)).status, 409)
  assert.equal((await admin('POST', '/doctors', { id:a, times:['25:77'] })).status, 400)
  assert.equal((await admin('POST', '/doctors', { id:a, name:'Новое имя', times:['10:00'] })).status, 200)
  assert.equal((await book('renamed', 'Новое имя')).status, 409)
  assert.equal((await book('disabled', a, '11:30')).status, 409)
  assert.equal((await book('still-open', b, '14:00')).status, 201)
})

test('quick callback, pricing enquiry, privacy and aggregate events', async t => {
  const f = await fixture(t)
  const guest = f.client(), admin = f.client()
  await admin('POST','/login',adminCredentials)
  const data = {mode:'call',phone:draft.phone,service:'therapy',callback:'17:45',source:'Подбор',askPrice:true}
  const quote = {count:2,extra:'hygiene',total:14500,demo:true,description:'Лечение зубов × 2 + Профессиональная гигиена × 1'}
  const post = more => guest('POST','/bookings',{id:'quote',draft:{...data,...more}})
  assert.equal((await post({callback:'25:00'})).status,400)
  assert.equal((await post({phone:'xxx'})).status,422)
  assert.equal((await post({quote:{...quote,total:1}})).status,409)
  assert.equal((await post({quote:{...quote,count:33}})).status,409)
  assert.equal((await post({})).status,201)
  assert.equal((await post({})).status,200)
  const rows=(await admin('GET','/bookings')).body
  assert.equal(rows.length,1)
  assert.equal(rows[0].quote,undefined)
  assert.equal(rows[0].service,'Лечение зубов')
  assert.equal(rows[0].callback,'17:45')
  assert.equal(rows[0].source,'Подбор')
  assert.equal(rows[0].askPrice,true)
  assert.deepEqual((await guest('GET','/slots')).body,[])
  assert.equal((await guest('POST','/events',{event:'phone'})).status,200)
  assert.equal((await guest('POST','/events',{event:draft.phone})).status,400)
  assert.equal((await guest('GET','/events')).status,401)
  assert.deepEqual((await admin('GET','/events')).body,{phone:1})
})

test('weekday exceptions and inclusive leave override online hours', async t=>{
  const f=await fixture(t), admin=f.client(), guest=f.client()
  await admin('POST','/login',adminCredentials)
  const [day,second,last]=calendarDays()
  const week=Array(7).fill(null)
  const index=(new Date(day+'T12:00:00').getDay()+6)%7
  week[index]=[]
  const id='demo-therapist'
  const edit = changes=>admin('POST','/doctors',{id,...changes})
  assert.equal((await edit({week:[[]]})).status,400)
  assert.equal((await edit({leaveStart:last,leaveEnd:second})).status,400)
  assert.equal((await edit({week,leaveStart:second,leaveEnd:last})).status,200)
  const book=day=>guest('POST','/bookings',{id:'hours',draft:{...draft,mode:'slot',doctor:id,day,time:'10:00'}})
  for(const d of [day,second,last]) assert.equal((await book(d)).status,409)
  week[index]=['10:00']
  assert.equal((await edit({week})).status,200)
  assert.equal((await book(day)).status,201)
})

test('Excel XML keeps user input in string cells and escapes markup', async ()=>{
  const {workbook}=await import('../src/export.js')
  const result=workbook([{name:'=1+1</Data><script>&',phone:'+70000000000'}])
  assert.ok(result.includes('ss:Type="String">=1+1&lt;/Data&gt;&lt;script&gt;&amp;'))
  assert.ok(!result.includes('<script>'))
})

test('last online day can be reserved but the following day cannot', async t => {
  const f = await fixture(t)
  const guest = f.client()
  const last = calendarDays().at(-1)
  const beyond = new Date(Date.parse(last) + 86400000).toISOString().slice(0,10)
  const book = day => guest('POST','/bookings',{id:'last-'+day,draft:{
    ...draft, mode:'slot', doctor:'demo-therapist', day, time:'10:00'
  }})
  assert.equal((await book(last)).status,201)
  assert.equal((await book(beyond)).status,422)
  const slots = (await guest('GET','/slots')).body
  assert.equal(slots.length,1)
  assert.equal(slots[0].appointment.day,last)
})

test('date-specific hours are private to edit, persisted, and bookable only for that doctor and date', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'mm-hours-'))
  const file = join(dir,'test.sqlite')
  const f = await fixture(t,file)
  const admin = f.client(), guest = f.client()
  await admin('POST','/login',adminCredentials)
  const a = 'demo-therapist', b = 'demo-orthopedist'
  const path = '/doctors/'+a+'/hours'
  const [day, next] = calendarDays()
  const add = {day,action:'add',time:'12:37'}
  const edit = changes => admin('PATCH',path,{...add,...changes})
  const book = (id, doctor, date) => guest('POST','/bookings',{id,draft:{...draft,mode:'slot',doctor,day:date,time:add.time}})
  assert.equal((await guest('PATCH',path,add)).status,401)
  await guest('POST','/register',person)
  assert.equal((await guest('PATCH',path,add)).status,403)
  for(const time of ['1:00','24:00','12:60','12:00:00',null]) assert.equal((await edit({time})).status,400)
  assert.equal((await edit({day:'2000-01-01'})).status,400)
  assert.equal((await edit({})).body.dates[day].join(','),'10:00,11:30,12:37,14:00')
  assert.equal((await edit({})).status,409)
  await admin('POST','/doctors',{id:a,name:'Новое имя',dates:{}})
  assert.equal((await book('other',b,day)).status,409)
  assert.equal((await book('later',a,next)).status,409)
  const result = await book('custom','',day)
  assert.equal(result.body.record.doctorId,a)
  assert.equal((await book('double',a,day)).status,409)
  assert.equal((await edit({action:'remove'})).status,409)
  assert.equal((await edit({action:'close'})).body.dates[day].length,0)
  assert.equal((await guest('GET','/slots')).body[0].appointment.time,add.time)
  await guest('POST','/bookings/custom/cancel',{revision:0})
  assert.equal((await edit({})).status,200)
  await f.close()
  const second=await fixture(t,file)
  t.after(() => rm(dir, {recursive:true,force:true}))
  const client=second.client()
  await client('POST','/login',adminCredentials)
  const doc = (await client('GET','/catalog')).body.doctors.find(d=>d.id===a)
  assert.deepEqual(doc.dates[day],['12:37'])
  assert.deepEqual((await client('PATCH',path,{...add,action:'remove'})).body.dates[day],[])
  assert.deepEqual((await client('PATCH',path,{day,action:'reset'})).body.dates,{})
  await client('POST','/doctors',{id:a,leaveStart:day,leaveEnd:day})
  assert.equal((await client('PATCH',path,add)).status,409)
})
