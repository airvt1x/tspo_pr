<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { api, catalog, user, refreshCatalog, refreshSession } from './api.js'
import { loadBookings, calendarDays, statuses, slotTimes, dayLabel } from './booking-model.js'
import DayHours from './DayHours.vue'
import Analytics from './Analytics.vue'
import DashboardAuth from './DashboardAuth.vue'
import DashboardBookings from './DashboardBookings.vue'
import './dashboard.css'

const tabs = { overview:'Обзор', requests:'Обращения', calls:'Звонки', stats:'Аналитика', calendar:'Календарь', services:'Услуги и цены', doctors:'Врачи' }
const tab = ref('overview')
const rows = ref([])
const selected = ref('')
const day = ref(calendarDays()[0])
const calendarDoctor = ref('')
function openHours(id) {
  calendarDoctor.value = id
  if (!calendarDays().includes(day.value)) day.value = calendarDays()[0]
  go('calendar')
  document.querySelector('.dash-top')?.scrollIntoView()
}
const editing = ref(null)
const busy = ref(false)
const error = ref('')
const notice = ref('')
const legacy = ref([])
const admin = computed(() => user.value?.role === 'admin')
const doctors = computed(() => tab.value === 'doctors')
const fields = computed(() => doctors.value
  ? { name:'Имя врача', specialty:'Специальность', bio:'О специалисте' }
  : { title:'Название услуги', category:'Направление', price:'Стоимость с валютой', summary:'Краткое описание', detail:'Описание для страницы услуги' })
const chart = computed(() => statuses.map(s => ({ ...s, count: rows.value.filter(r => r.status === s.id).length })))
const appointments = computed(() => rows.value.filter(r => r.appointment && !['completed','cancelled'].includes(r.status)).sort((a,b) => (a.appointment.day+a.appointment.time).localeCompare(b.appointment.day+b.appointment.time)))
const visits = computed(() => appointments.value.filter(r => r.appointment.day === day.value))
const weekdays = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс']
const calls = computed(()=>rows.value.filter(r=>r.mode==='call' && ['new','in_progress'].includes(r.status)).reverse())
const clock = ref(Date.now())
const waiting = computed(()=>rows.value.filter(r=>r.status==='new' && !r.callback && clock.value-Date.parse(r.created)>=15*60000))
function editItem(item={}) {
  editing.value = doctors.value
    ? { ...item, dates:undefined, times:[...(item.times || slotTimes)], week:(item.week || Array(7).fill(null)).map(day => day && [...day]) }
    : {...item}
  document.querySelector('.dash-top')?.scrollIntoView()
}
let timer
let version = 0
async function reload() {
  const request = ++version
  if (!admin.value) { rows.value = []; return }
  try {
    const data = await api('/bookings')
    if (request === version && admin.value) rows.value = data
  } catch (e) { error.value = e.message }
}
async function sync() {
  try {
    await refreshSession()
    await Promise.all([reload(),refreshCatalog()])
  } catch(e) { error.value = e.message }
}
function go(next, id = '') {
  tab.value = next
  selected.value = id
  error.value = notice.value = ''
  editing.value = null
}
watch(admin, () => {
  go('overview')
  reload()
  try { legacy.value = admin.value ? loadBookings(localStorage) : [] }
  catch { legacy.value = [] }
}, { immediate:true })
onMounted(() => {
  timer = setInterval(()=>{
    clock.value=Date.now()
    if (admin.value && !document.hidden && ['overview','calls'].includes(tab.value)) reload()
  },30000)
  sync(); window.addEventListener('focus',sync) })
onUnmounted(() => { clearInterval(timer); version++; window.removeEventListener('focus',sync) })
async function run(action, message) {
  if (busy.value) return
  busy.value = true
  notice.value = error.value = ''
  try {
    const response = await action()
    if (response?.errors) throw new Error(Object.values(response.errors).join(' '))
    if (response?.imported != null) {
      legacy.value = []
      notice.value = 'Загружено: ' + response.imported + '. Пропущено: ' + response.skipped
    } else notice.value = message
    editing.value = null
    await sync()
  } catch(e) { error.value = e.message }
  finally { busy.value = false }
}
function remove(item) {
  if (confirm('Удалить «' + (item.title || item.name) + '» из каталога?')) {
    run(() => api('/'+tab.value+'/'+encodeURIComponent(item.slug || item.id),'DELETE'),'Карточка удалена')
  }
}
function reset() {
  if (confirm('Удалить все учебные заявки с сервера?')) run(() => api('/bookings','DELETE'),'Заявки удалены')
}
</script>
<template>
  <DashboardAuth v-if="!user" admin />
  <div v-else-if="!admin" class="dash dash-message">
    <h1>Вы вошли как пациент</h1><RouterLink to="/account" class="dash-primary">Мои записи</RouterLink>
    <button class="dash-text" @click="run(() => api('/logout','POST'))">Выйти из аккаунта</button><p role="alert">{{ error }}</p>
  </div>
  <div v-else class="dash admin-layout">
    <aside class="admin-nav">
      <strong>Мега Мед</strong><small>Администратор</small>
      <nav aria-label="Разделы администратора">
        <button v-for="(label,key) in tabs" :key="key" :aria-pressed="tab===key" @click="go(key)">{{ label }}<span v-if="key==='calls' && calls.length">{{ calls.length }}</span></button>
      </nav>
      <button class="dash-text" @click="run(() => api('/logout','POST'))">Выйти</button>
    </aside>
    <section>
      <header class="dash-top"><h1>{{ tabs[tab] }}</h1><RouterLink class="dash-primary" to="/booking">Создать заявку</RouterLink></header>
      <p v-if="error" class="dash-error" role="alert">{{ error }}</p>
      <p v-if="notice" class="dash-notice" role="status">{{ notice }}</p>
      <template v-if="tab==='overview'">
        <article v-if="waiting.length" class="dash-card">
          <h2>Без ответа дольше 15 минут · {{ waiting.length }}</h2>
          <button v-for="r in waiting" :key="r.id" class="dash-row" @click="go('requests',r.id)">{{ r.name }} · {{ r.service }} ↗</button>
        </article>
        <article class="dash-card">
          <div class="dash-split"><h2>Всего заявок · {{ rows.length }}</h2><button class="dash-text" @click="sync">Обновить</button></div>
          <div class="dash-bar" v-for="s in chart" :key="s.id"><span>{{ s.title }}</span><meter min="0" :max="rows.length || 1" :value="s.count" :aria-label="s.title" /><b>{{ s.count }}</b></div>
        </article>
        <article class="dash-card"><h2>Новые обращения</h2>
          <p v-if="!chart[0].count">Новых заявок пока нет.</p>
          <button v-for="row in rows.filter(r=>r.status==='new').slice(0,5)" :key="row.id" class="dash-row" @click="go('requests',row.id)">{{ row.name }} · {{ row.service }} ↗</button>
        </article>
        <button v-if="legacy.length" class="dash-secondary" :disabled="busy" @click="run(()=>api('/import','POST',{records:legacy}))">Загрузить старые заявки ({{ legacy.length }})</button>
        <button v-if="rows.length" class="dash-text dash-danger" :disabled="busy" @click="reset">Сбросить демо</button>
      </template>
      <DashboardBookings v-else-if="tab==='requests'" :rows="rows" :selected="selected" @reload="reload"/>
      <Analytics v-else-if="tab==='stats'" :rows="rows"/>
      <template v-else-if="tab==='calls'">
        <p class="dash-subtle">Новые звонки и звонки в работе. Сначала самые ранние заявки.</p>
        <DashboardBookings v-if="calls.length" :rows="calls" @reload="reload"/>
        <article v-else class="dash-card">Все звонки обработаны</article>
      </template>
      <template v-else-if="tab==='calendar'">
        <DayHours v-model:day="day" v-model:doctor-id="calendarDoctor" :visits="visits" @reload="sync"/>
        <article class="dash-card"><h2>Визиты всех врачей за день</h2>
          <p v-if="!visits.length">На этот день визитов нет.</p>
          <button v-for="r in visits" :key="r.id" class="dash-row" @click="go('requests',r.id)">{{ r.appointment.time }} · {{ r.doctor || 'Врач не назначен' }} · {{ r.name }} · {{ r.service }} ↗</button>
        </article>
        <article class="dash-card" v-if="appointments.length"><h2>Дни с записями</h2>
          <button v-for="date in new Set(appointments.map(r=>r.appointment.day))" :key="date" class="dash-secondary" @click="day=date">{{ dayLabel(date) }}</button>
        </article>
      </template>
      <template v-else>
        <button v-if="!editing" class="dash-secondary" @click="editItem()">{{ doctors ? 'Добавить врача' : 'Добавить услугу' }}</button>
        <form v-else class="dash-card dash-form" @submit.prevent="run(()=>api('/'+tab,'POST',editing),'Изменения сохранены')">
          <label v-for="(label,key) in fields" :key="key">{{ label }}
            <textarea v-if="['detail','bio'].includes(key)" v-model="editing[key]" rows="4" />
            <input v-else v-model.trim="editing[key]" :required="['name','title','specialty'].includes(key)">
          </label>
          <fieldset v-if="doctors" class="doctor-hours">
            <legend>Основные часы · МСК</legend>
            <label v-for="time in slotTimes" :key="time"><input type="checkbox" v-model="editing.times" :value="time"> {{ time }}</label>
            <small>Это шаблон. Произвольное время для конкретной даты добавляется в разделе «Календарь».</small>
          </fieldset>
          <template v-if="doctors">
            <fieldset class="doctor-hours">
              <legend>Исключения по дням недели</legend>
              <small>Выберите день и отметьте часы. Оставьте часы пустыми для выходного.</small>
              <div v-for="(label,i) in weekdays" :key="label" class="weekline">
                <label><input type="checkbox" :checked="editing.week[i]!==null" @change="editing.week[i]=$event.target.checked ? [] : null">{{ label }}</label>
                <span v-if="!editing.week[i]">Основные часы</span>
                <template v-else>
                  <label v-for="time in slotTimes" :key="time"><input type="checkbox" v-model="editing.week[i]" :value="time" :aria-label="label+' '+time">{{ time }}</label>
                  <strong v-if="!editing.week[i].length">Выходной</strong>
                </template>
              </div>
            </fieldset>
            <div class="dash-fields">
              <label>Отпуск с<input type="date" v-model="editing.leaveStart" :required="!!editing.leaveEnd"></label>
              <label>По включительно<input type="date" v-model="editing.leaveEnd" :required="!!editing.leaveStart" :min="editing.leaveStart"></label>
            </div>
          </template>
          <small v-else>Укажите стоимость по прайсу клиники или оставьте поле пустым, если цена зависит от осмотра.</small>
          <div><button class="dash-primary" :disabled="busy">Сохранить</button> <button type="button" class="dash-text" @click="editing=null">Отмена</button></div>
        </form>
        <article class="dash-card dash-split" v-for="item in catalog[tab]" :key="item.slug || item.id">
          <div><h2>{{ item.title || item.name }}</h2><p>{{ item.price || item.specialty }}</p><p v-if="doctors">Основные часы · {{ item.times.join(' · ') || 'не заданы' }}</p></div>
          <div><button v-if="doctors" class="dash-secondary" @click="openHours(item.id)">Время на дату</button>
          <button class="dash-text" @click="editItem(item)">Изменить</button>
          <button class="dash-text dash-danger" :disabled="busy" @click="remove(item)">Удалить</button></div>
        </article>
      </template>
    </section>
  </div>
</template>

<style scoped>
.weekline { display:flex;gap:12px;flex-wrap:wrap;width:100%;align-items:center;font-size:14px }
.doctor-hours { display:flex; flex-wrap:wrap; gap:16px; border:1px solid var(--line); border-radius:12px; min-width:0; padding:16px; }
.doctor-hours label { display:flex; align-items:center; gap:6px; cursor:pointer; }
.doctor-hours input { width:20px; height:20px; min-height:0; accent-color:#08716e; }
.doctor-hours small { width:100%; }
</style>
