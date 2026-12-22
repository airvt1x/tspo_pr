<script setup>
import { computed, ref, watch, watchEffect } from 'vue'
import { calendarDays, dayLabel } from './booking-model.js'
import { timesFor } from './visit.js'
import { catalog } from './api.js'
import { freeDoctor, useSlots } from './useSlots.js'
import Icon from './Icon.vue'

import { callMe } from './contact.js'
const emit = defineEmits(['nearest'])
const props = defineProps({ service: String, doctor: String })
const localDoctor = ref('')
const doctorId = computed(() => props.doctor ?? localDoctor.value)
const doctorName = computed(() => catalog.doctors.find(d => d.id === doctorId.value)?.name)
const preferences = computed(() => ({ service: props.service || undefined, doctor: doctorId.value || undefined }))
const days = ref(calendarDays())
const selected = ref(days.value[0])
let manual = false
const { records, state, refresh } = useSlots(selectDay)
function selectDay() {
  days.value = calendarDays()
  if (!manual || !days.value.includes(selected.value)) {
    selected.value = days.value.find(day => available.value[day].length) || days.value[0]
  }
}
watch(doctorId, () => {
  if (!available.value[selected.value]?.length) manual = false
  selectDay()
})
const available = computed(() => Object.fromEntries(days.value.map(day =>
  [day, timesFor(catalog.doctors, doctorId.value, day).map(time => ({ time, doctor: freeDoctor(records.value, doctorId.value, day, time) })).filter(item => item.doctor)]
)))
watchEffect(() => {
  const day = days.value.find(d=>available.value[d].length)
  const slot = day && available.value[day][0]
  emit('nearest',state.value==='ready' && slot ? {day,time:slot.time,doctor:slot.doctor.id} : null)
})
const month = computed(() => selected.value.slice(0,7))
const monthLabel = computed(() => new Date(selected.value+'T12:00:00')
  .toLocaleDateString('ru-RU',{month:'long',year:'numeric'}))
const monthDates = computed(() => {
  const [year,m] = month.value.split('-').map(Number)
  return Array.from({length:new Date(year,m,0).getDate()}, (_,i) =>
    month.value+'-'+String(i+1).padStart(2,'0'))
})
const firstColumn = computed(() => (new Date(monthDates.value[0]+'T12:00:00').getDay()+6)%7+1)
function changeMonth(direction) {
  const other = days.value.filter(day => direction < 0 ? day.slice(0,7)<month.value : day.slice(0,7)>month.value)
  if (!other.length) return
  selected.value = other.find(day => available.value[day].length) || other[0]
  manual = true
}
const plural = new Intl.PluralRules('ru')
function countLabel(n) {
  if (!n) return 'Нет свободного времени'
  return n + ' ' + ({one:'окно',few:'окна',many:'окон'})[plural.select(n)]
}
</script>
<template>
  <section class="schedule">
    <h2>Ближайшее время</h2>
    <p>{{ doctorName || 'Любой специалист' }} · Демо · МСК</p>
    <select v-if="props.doctor === undefined" v-model="localDoctor" aria-label="Врач">
      <option value="">Любой специалист</option>
      <option v-for="d in catalog.doctors" :key="d.id" :value="d.id">{{ d.name }}</option>
    </select>
    <div class="month-nav">
      <button aria-label="Предыдущий месяц" :disabled="days[0].startsWith(month)" @click="changeMonth(-1)">‹</button>
      <strong aria-live="polite">{{ monthLabel }}</strong>
      <button aria-label="Следующий месяц" :disabled="days.at(-1).startsWith(month)" @click="changeMonth(1)">›</button>
    </div>
    <div class="week" aria-hidden="true">
      <span v-for="name in ['Пн','Вт','Ср','Чт','Пт','Сб','Вс']" :key="name">{{ name }}</span>
    </div>
    <div class="days" role="group" aria-label="Дни приёма">
      <button v-for="(day,index) in monthDates" :key="day" type="button"
        :style="index===0 ? {gridColumnStart:firstColumn} : undefined"
        :aria-pressed="selected === day" :data-day="day"
        :aria-label="dayLabel(day) + (available[day] && state==='ready' ? ', '+countLabel(available[day].length) : '')"
        :disabled="state!=='ready' || !available[day]?.length"
        @click="selected = day; manual = true">{{ index+1 }}</button>
    </div>
    <p class="chosen" aria-live="polite">{{ dayLabel(selected,true) }}<span v-if="state==='ready'">{{ countLabel(available[selected].length) }}</span></p>
    <div class="times" aria-live="polite">
      <p v-if="state === 'error'">Расписание недоступно. <button @click="refresh">Повторить</button></p>
      <p v-else-if="state === 'loading'">Проверяем время…</p>
      <p v-else-if="!available[selected].length">Нет свободного времени. Выберите другую дату или закажите звонок.</p>
      <template v-else>
        <RouterLink v-for="{time, doctor} in available[selected]" :key="selected + time + doctor.id" :to="{path:'/booking',query:{...preferences,doctor:doctor.id,day:selected,time}}">
          <span>{{ time }}<small v-if="!doctorId">{{ doctor.name }}</small></span> <Icon name="up" :size="16"/>
        </RouterLink>
      </template>
    </div>
    <button class="callback" @click="callMe('Расписание',service,doctorId)">Заказать звонок <Icon name="arrow" :size="16"/></button>
  </section>
</template>
<style scoped>
.schedule { padding:clamp(18px,3vw,42px); background:#e4f1f3; border-radius:20px; min-width:0; }
h2 { font-size:clamp(25px,2.4vw,36px); letter-spacing:-.05em; font-weight:650; }
p { font-size:14px; color:var(--muted); margin:7px 0; }
select { font:inherit; width:100%; padding:10px; border:1px solid #aac3cb; border-radius:10px; color:inherit; background:white; }
.times a small { margin:0; overflow-wrap:anywhere; }
.times a span { min-width:0; }
.times a svg { flex:none; }

.times { display:grid; gap:8px; }
button { cursor:pointer; color:#075954; background:none; border:0; text-decoration:underline; }
.month-nav {display:flex;align-items:center;justify-content:space-between;margin:16px 0 8px}
.month-nav strong::first-letter,.chosen::first-letter {text-transform:uppercase}
.month-nav button,.days button {text-decoration:none;border-radius:9px;min-height:38px;transition:background .18s,color .18s}
.month-nav button {font-size:26px;width:40px}
.week,.days {display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;text-align:center}
.week {font-size:12px;color:var(--muted);margin-bottom:7px}
.days button {padding:0;background:white;font-size:15px;font-weight:650}
.month-nav button:hover:enabled,.days button:hover:enabled {background:#08716e;color:white}
.month-nav button:disabled,.days button:disabled {background:none;cursor:default;color:#758b94}
.days button[aria-pressed=true]:enabled {background:#142f45;color:white}
.chosen {display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin:15px 0 10px;font-weight:700;color:var(--ink)}
.chosen span {font-size:13px;font-weight:500}
small { display:block; margin-top:5px; font-size:12px; font-weight:500; }
@media(max-width:400px){.week,.days {gap:2px}.schedule{padding:14px}.days button{font-size:14px}}
.times { grid-template-columns:repeat(2,1fr); min-height:108px; align-content:start; }
.times p { grid-column:1/-1; }
.times a { padding:6px clamp(8px,1vw,16px); min-height:50px; display:flex; align-items:center; justify-content:space-between; background:white; border-radius:10px; color:#075954; font-weight:700; transition:background .18s,color .18s; }
.times a:hover,.times a:focus-visible { background:#08716e; color:white; }
.callback { display:inline-flex; align-items:center; gap:9px; font-size:14px; color:#075954; font-weight:700; margin-top:22px; }
.callback:hover { text-decoration:underline; }
@media(prefers-reduced-motion:no-preference) {
  .times a { animation:arrive .24s ease-out backwards; }
  .times a:nth-child(even) { animation-delay:.04s; }
  @keyframes arrive { from { opacity:0; transform:translateY(5px); } }
}
</style>
