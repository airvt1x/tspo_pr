<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { calendarDays, dayLabel, localDay, modes, recordStatus, validTime, validateDraft } from './booking-model.js'
import './booking.css'
import { freeDoctor, useSlots } from './useSlots.js'
import ToothChart from './ToothChart.vue'
import { api, catalog, user } from './api.js'

import { useRoute } from 'vue-router'
import { validPhone } from './booking-model.js'
import { timesFor } from './visit.js'
const route = useRoute()
const selectedDoctor = catalog.doctors.find(d => String(d.id) === route.query.doctor)
const props = defineProps({
  service: { type: String, default: '' },
  services: { type: Array, default: () => [] },
})
const defaultService = 'Помогите выбрать услугу'
const serviceOptions = computed(() => props.services.map((item) => item.title))
const form = reactive({ mode: 'call', service: defaultService, name: user.value?.role === 'patient' ? user.value.name : '', phone: '', day: '', time: '', doctor: selectedDoctor?.id || '', teeth: [] })
const errors = ref({})
const problem = ref('')
const saving = ref(false)
const saved = ref(null)
const formElement = ref(null)
const heading = ref(null)
const now = ref(new Date())
const days = computed(() => calendarDays(now.value))
const doctor = computed(() => catalog.doctors.find(d => d.id === form.doctor))
const dayTimes = day => timesFor(catalog.doctors, form.doctor, day)
const times = computed(() => dayTimes(form.day))
const available = time => freeDoctor(records.value, form.doctor, form.day, time)
const openDays = computed(() => new Set(days.value.filter(day =>
  dayTimes(day).some(time => freeDoctor(records.value, form.doctor, day, time)))))
const dayIsFull = computed(() => !times.value.some(available))
watch(() => form.doctor, () => {
  if (form.mode === 'slot') {
    dateChanged()
    if (!openDays.value.has(form.day)) form.day = openDays.value.values().next().value || days.value[0]
  }
})
const doneTitle = computed(() => saved.value?.mode === 'slot' && saved.value.status === 'new' && saved.value.appointment ? 'Окно выбрано' : 'Заявка готова')
let requestId

watch(() => props.service, (value) => {
  form.service = serviceOptions.value.includes(value) ? value : defaultService
}, { immediate: true })

const { records, state, refresh } = useSlots(() => {
  now.value = new Date()
  if (form.mode !== 'slot') return
  if (!days.value.includes(form.day)) {
    form.day = days.value[0]
    form.time = ''
    errors.value.time = 'Расписание обновилось. Выберите день и время заново.'
  } else if (form.time && !available(form.time)) {
    form.time = ''
    errors.value.time = 'Это время уже занято. Выберите другое окно.'
  }
})

if (validTime(route.query.time)) {
  form.mode = 'slot'
  if (days.value.includes(route.query.day)) {
    form.day = route.query.day
    form.time = route.query.time
  } else {
    form.day = days.value[0]
    errors.value.time = 'Дата недоступна. Выберите день и время заново.'
  }
}
watch(() => form.mode, (mode) => {
  errors.value = {}
  form.day = mode === 'slot' ? (openDays.value.values().next().value || days.value[0]) : ''
  form.time = ''
})

function demoContact() {
  form.name = 'Тестовый пациент'
  form.phone = '+7 (000) 000-00-00'
  delete errors.value.name
  delete errors.value.phone
}
function dateChanged() {
  form.time = ''
  delete errors.value.time
}
async function showErrors(result) {
  errors.value = result
  await nextTick()
  const firstInvalid = formElement.value?.querySelector('[aria-invalid="true"]:not(:disabled)')
  if (firstInvalid) firstInvalid.focus()
  else if (result.time && dayIsFull.value) formElement.value?.querySelector('#mm-slotday')?.focus()
}
async function submit() {
  if (saving.value || saved.value || (form.mode === 'slot' && state.value !== 'ready')) return
  now.value = new Date()
  const invalid = validateDraft(form, now.value, times.value)
  if (Object.keys(invalid).length) return showErrors(invalid)
  saving.value = true
  problem.value = ''
  try {
    requestId ??= globalThis.crypto.randomUUID()
    const result = await api('/bookings', 'POST', { draft: { ...form, source:route.query.time ? 'Расписание' : route.query.service ? 'Услуга' : 'Форма' }, id: requestId })
    if (result.errors) {
      await refresh()
      problem.value = result.errors.service || result.errors.doctor || result.errors.record || result.errors.teeth || ''
      return await showErrors(result.errors)
    }
    saved.value = result.record
    await nextTick()
    heading.value?.focus()
  } catch {
    problem.value = 'Заявка не сохранена. Проверьте доступность сервера и выбранную услугу.'
  } finally {
    saving.value = false
  }
}
function startAgain() {
  requestId = undefined
  saved.value = null
  Object.assign(form, { mode: 'call', name: user.value?.role === 'patient' ? user.value.name : '', phone: '', day: '', time: '', doctor: selectedDoctor?.id || '', teeth: [] })
  refresh()
  nextTick(() => heading.value?.focus())
}
</script>

<template>
  <div class="mm-flow">
    <nav class="mm-crumb" aria-label="Хлебные крошки"><RouterLink to="/">Главная</RouterLink><span aria-hidden="true">/</span> Запись</nav>
    <div v-if="saved" class="mm-receipt">
      <span class="mm-check" aria-hidden="true">✓</span>
      <p class="mm-kicker">Демонстрационная запись</p>
      <h1 ref="heading" tabindex="-1">{{ doneTitle }}</h1>
      <p class="mm-intro">Заявка сохранена на локальном сервере. В клинику она не отправлялась.</p>
      <dl class="mm-summary">
        <div><dt>Пациент</dt><dd>{{ saved.name }}</dd></div>
        <div><dt>Услуга</dt><dd>{{ saved.service }}</dd></div>
        <div v-if="saved.doctor"><dt>Врач</dt><dd>{{ saved.doctor }}</dd></div>
        <div v-if="saved.teeth?.length"><dt>Зубы</dt><dd>{{ saved.teeth.join(', ') }}</dd></div>
        <div v-if="saved.appointment"><dt>Время визита</dt><dd>{{ dayLabel(saved.appointment.day) }}, {{ saved.appointment.time }}</dd></div>
        <div v-else-if="saved.mode === 'wish'"><dt>Желаемое время</dt><dd>{{ dayLabel(saved.day) }}, {{ saved.time }}</dd></div>
        <div><dt>Телефон</dt><dd>{{ saved.phone }}</dd></div>
        <div><dt>Статус</dt><dd>{{ recordStatus(saved) }}</dd></div>
      </dl>
      <div class="mm-actions"><RouterLink v-if="user?.role === 'patient'" class="mm-primary" to="/account">Мои записи</RouterLink><RouterLink v-else class="mm-primary" to="/demo">Открыть экран администратора <span aria-hidden="true">↗</span></RouterLink><button class="mm-linkbtn" @click="startAgain">Новая заявка</button></div>
    </div>
    <template v-else>
      <div class="mm-title"><p class="mm-kicker"><span class="mm-dot"></span> Демонстрационная форма</p><h1 ref="heading" tabindex="-1">Запись на приём</h1></div>
      <p v-if="!user" class="signin-note"><RouterLink :to="{path:'/account', query:{next:route.fullPath}}">Войдите в кабинет</RouterLink>, чтобы увидеть запись в истории и управлять ею.</p>
      <div class="progress-label">Заполнение заявки <progress max="3" :value="Number(!!form.name.trim()) + Number(validPhone(form.phone)) + Number(form.mode==='call' || !!(form.day && form.time))" /></div>
      <div class="mm-layout">
        <form ref="formElement" class="mm-form" novalidate @submit.prevent="submit">
          <fieldset class="mm-group">
            <legend>Как вам удобно записаться?</legend>
            <label v-for="mode in modes" :key="mode.id" class="mm-mode" :class="{ 'mm-selected': form.mode === mode.id }">
              <input v-model="form.mode" type="radio" name="booking-mode" :value="mode.id" />
              <span><strong>{{ mode.title }}</strong><small>{{ mode.detail }}</small></span>
            </label>
          </fieldset>
          <div class="mm-field"><label for="mm-service">Услуга</label><select id="mm-service" v-model="form.service"><option>{{ defaultService }}</option><option v-for="s in serviceOptions" :key="s">{{ s }}</option></select></div>
          <div class="mm-field">
            <label for="doctor">Специалист · учебное расписание</label>
            <select id="doctor" v-model="form.doctor">
              <option value="">Любой специалист</option>
              <option v-for="doc in catalog.doctors" :key="doc.id" :value="doc.id">{{ doc.name }} · {{ doc.specialty }}</option>
            </select>
          </div>
          <details class="chart-toggle"><summary>Отметить зубы на схеме · необязательно</summary><ToothChart v-model="form.teeth" /></details>
          <div v-if="form.mode === 'wish'" class="mm-fields mm-expand">
            <div class="mm-field"><label for="mm-day">Желаемый день</label><input id="mm-day" required v-model="form.day" type="date" :min="localDay(now)" :aria-invalid="!!errors.day" :aria-describedby="errors.day ? 'mm-day-error' : undefined" @input="delete errors.day" /><small v-if="errors.day" id="mm-day-error" class="mm-error">{{ errors.day }}</small></div>
            <div class="mm-field"><label for="mm-time">Удобное время</label><input id="mm-time" required v-model="form.time" type="time" :aria-invalid="!!errors.time" :aria-describedby="errors.time ? 'mm-time-error' : undefined" @input="delete errors.time" /><small v-if="errors.time" id="mm-time-error" class="mm-error">{{ errors.time }}</small></div>
          </div>
          <div v-if="form.mode === 'slot'" class="mm-expand mm-schedule">
            <div class="mm-field"><label for="mm-slotday">День приёма · на месяц вперёд</label><select id="mm-slotday" v-model="form.day" @change="dateChanged"><option v-for="day in days" :key="day" :value="day" :disabled="state==='ready' && !openDays.has(day)">{{ dayLabel(day, true) }}{{ state==='ready' && !openDays.has(day) ? ' · нет мест' : '' }}</option></select></div>
            <p v-if="state === 'error'" role="alert" class="mm-error">Расписание недоступно. <button class="mm-linkbtn" type="button" @click="refresh">Повторить</button></p>
            <p v-else-if="state === 'loading'" role="status">Проверяем время…</p>
            <fieldset v-else class="mm-group mm-slots"><legend>Демонстрационные окна</legend>
              <div class="mm-slotlist"><label v-for="time in times" :key="time" :class="{ 'mm-unavailable': !available(time), 'mm-active': form.time === time }">
                <input v-model="form.time" type="radio" required name="booking-slot" :value="time" :disabled="!available(time)" :aria-invalid="!!errors.time" :aria-describedby="errors.time ? 'mm-slot-error' : undefined" @change="delete errors.time" />
                <span>{{ time }}<small v-if="!available(time)">занято</small><small v-else-if="!form.doctor">{{ available(time).name }}</small></span>
              </label></div>
              <p v-if="dayIsFull" class="mm-schedule-note" role="status">{{ openDays.size ? 'На этот день нет свободного времени. Выберите другую дату.' : 'На ближайший месяц свободных мест нет. Выберите другого врача или закажите звонок.' }}</p>
              <small v-if="errors.time" id="mm-slot-error" class="mm-error">{{ errors.time }}</small>
            </fieldset>
          </div>
          <div class="mm-contacthead"><h2>Контакты</h2><button class="mm-linkbtn" type="button" @click="demoContact">Подставить тестовые данные</button></div>
          <div class="mm-fields">
            <div class="mm-field"><label for="mm-name">Имя</label><input id="mm-name" required v-model="form.name" maxlength="80" autocomplete="off" placeholder="Как к вам обращаться" :aria-invalid="!!errors.name" :aria-describedby="errors.name ? 'mm-name-error' : undefined" @input="delete errors.name" /><small v-if="errors.name" id="mm-name-error" class="mm-error">{{ errors.name }}</small></div>
            <div class="mm-field"><label for="mm-phone">Телефон</label><input id="mm-phone" required v-model="form.phone" type="tel" maxlength="30" autocomplete="off" placeholder="+7 (___) ___-__-__" :aria-invalid="!!errors.phone" :aria-describedby="errors.phone ? 'mm-phone-error' : undefined" @input="delete errors.phone" /><small v-if="errors.phone" id="mm-phone-error" class="mm-error">{{ errors.phone }}</small></div>
          </div>
          <p v-if="problem" role="alert" class="mm-error">{{ problem }}</p>
          <button type="submit" class="mm-primary"  :disabled="saving || (form.mode === 'slot' && state !== 'ready')">{{ saving ? 'Сохраняем…' : 'Создать тестовую заявку' }} <span aria-hidden="true">↗</span></button>
        </form>
        <aside class="mm-side">
          <div class="mm-sidehead"><span class="mm-dot"></span> Мега Мед</div>
          <h2>Ваш визит</h2>
          <dl class="mm-summary"><div><dt>Способ записи</dt><dd>{{ modes.find(m => m.id === form.mode)?.title }}</dd></div><div><dt>Услуга</dt><dd>{{ form.service }}</dd></div><div v-if="form.day && form.time"><dt>Время</dt><dd>{{ dayLabel(form.day) }}, {{ form.time }}</dd></div><div v-if="form.doctor"><dt>Врач</dt><dd>{{ doctor?.name }}</dd></div><div v-if="form.teeth.length"><dt>Зубы</dt><dd>{{ form.teeth.join(', ') }}</dd></div><div><dt>Адрес</dt><dd>Москва, Беловежская ул., 57</dd></div></dl>
          <p class="mm-note">Для показа используйте тестовые контакты. Заявку увидит администратор учебного сервера.</p>
        </aside>
      </div>
    </template>
  </div>
</template>
