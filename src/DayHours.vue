<script setup>
import { computed, ref, watch } from 'vue'
import { api, catalog } from './api.js'
import { calendarDays, dayLabel, validTime } from './booking-model.js'
import { hours, onLeave } from './visit.js'

const props = defineProps({ visits: Array })
const emit = defineEmits(['reload'])
const day = defineModel('day')
const doctorId = defineModel('doctorId')
const time = ref('')
const notice = ref('')
const error = ref('')
const saving = ref(false)
const days = ref(calendarDays())
const doctor = computed(() => catalog.doctors.find(d => d.id === doctorId.value))
const custom = computed(() => doctor.value?.dates?.[day.value] !== undefined)
const occupied = computed(() => new Set(props.visits
  .filter(r => !r.doctorId || r.doctorId === doctorId.value)
  .map(r => r.appointment.time)))
const schedule = computed(() => doctor.value && day.value ? hours(doctor.value,day.value) : [])
const free = computed(() => schedule.value.filter(t=>!occupied.value.has(t)))
const exceptions = computed(() => days.value.filter(d => doctor.value?.dates?.[d] !== undefined))
watch(() => catalog.doctors, list => {
  days.value = calendarDays()
  if (!doctor.value) doctorId.value = list[0]?.id || ''
}, {immediate:true})
watch([day,doctorId], () => { time.value = notice.value = error.value = '' })

async function change(action, value) {
  if (saving.value || !doctor.value) return
  const id = doctorId.value
  const date = day.value
  error.value = notice.value = ''
  if (action === 'add' && !validTime(value)) {
    error.value = 'Введите часы и минуты.'
    return
  }
  saving.value = true
  try {
    const { dates } = await api('/doctors/'+encodeURIComponent(id)+'/hours','PATCH',{day:date,action,time:value})
    const target = catalog.doctors.find(d=>d.id===id)
    if (target) target.dates = dates
    if (date === day.value && id === doctorId.value) {
      time.value = ''
      notice.value = {
        add:'Добавлено время '+value, remove:'Убрано время '+value,
        reset:'Восстановлен обычный график', close:'Онлайн-запись на этот день закрыта',
      }[action]
    }
  } catch (e) {
    error.value = e.message
    emit('reload')
  } finally { saving.value = false }
}
</script>

<template>
  <article class="dash-card day-hours">
    <h2>Время для онлайн-записи</h2>
    <div class="dash-fields">
      <label>Врач
        <select id="hours-doctor" v-model="doctorId" :disabled="saving">
          <option v-for="d in catalog.doctors" :key="d.id" :value="d.id">{{ d.name }} · {{ d.specialty }}</option>
        </select>
      </label>
      <label>Дата приёма<input id="hours-day" type="date" v-model="day" :disabled="saving"></label>
    </div>
    <p v-if="!doctor">Добавьте врача в разделе «Врачи».</p>
    <p v-else-if="!days.includes(day)">Открыть время можно с {{ dayLabel(days[0]) }} по {{ dayLabel(days.at(-1)) }} включительно.</p>
    <p v-else-if="onLeave(doctor,day)">Врач в отпуске. Выберите другую дату или измените отпуск в карточке врача.</p>
    <template v-else>
      <div class="dash-split">
        <strong>{{ dayLabel(day,true) }} · {{ custom ? 'Особый график' : 'Обычный график' }}</strong>
        <span class="dash-subtle">Свободно · {{ free.length }}</span>
      </div>
      <div class="chips">
        <button type="button" class="dash-secondary" v-for="t in free" :key="t" :disabled="saving"
          :aria-label="'Убрать время '+t" @click="change('remove', t)">{{ t }} <span aria-hidden="true">×</span></button>
        <span class="taken" v-for="t in occupied" :key="'busy-'+t">{{ t }} · занято</span>
      </div>
      <p v-if="!free.length">Нет свободных окон. Добавьте время ниже.</p>
      <form class="add-time" @submit.prevent="change('add',time)">
        <label>Начало приёма · МСК<input id="hours-time" v-model="time" type="time" step="60" required :disabled="saving" @input="error=notice=''"></label>
        <button class="dash-primary" :disabled="saving">Добавить время</button>
      </form>
      <small>Изменения сохраняются сразу и действуют только на эту дату. Для удаления свободного времени нажмите ×. Назначенные визиты сохранятся.</small>
      <div class="chips">
        <button type="button" v-if="custom" class="dash-text" :disabled="saving" @click="change('reset')">Вернуть обычный график</button>
        <button type="button" v-if="free.length" class="dash-text dash-danger" :disabled="saving" @click="change('close')">Закрыть запись на день</button>
      </div>
    </template>
    <p v-if="error" role="alert" class="dash-error">{{ error }}</p>
    <p v-if="notice" role="status" class="dash-notice">{{ notice }}</p>
    <div v-if="exceptions.length" class="chips">
      <small>Особые даты</small>
      <button v-for="d in exceptions" :key="d" type="button" class="dash-text" :disabled="saving" @click="day=d">{{ dayLabel(d,true) }}</button>
    </div>
  </article>
</template>
<style scoped>
.day-hours {display:grid;grid-template-columns:minmax(0,1fr);gap:16px}
.chips,.add-time {display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.chips:empty {display:none}
.chips .dash-secondary,.taken {padding:10px 14px;font-variant-numeric:tabular-nums}
.taken {background:#eef1f4;border-radius:10px;font-size:14px;color:#425668}
.add-time {align-items:end;gap:12px;border-top:1px solid var(--line);padding-top:16px}
.add-time label {flex:1 1 175px;max-width:260px}
.add-time button {justify-content:center}
.day-hours .dash-text {padding:5px 0;margin-right:12px}
.day-hours .dash-error,.day-hours .dash-notice {margin:0}
@media(max-width:540px){.add-time label,.add-time button{width:100%;max-width:none}}
</style>
