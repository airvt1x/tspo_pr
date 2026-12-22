<script setup>
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { api, user, refreshSession } from './api.js'
import { dayLabel, statuses } from './booking-model.js'
import DashboardAuth from './DashboardAuth.vue'
import DashboardHistory from './DashboardHistory.vue'
import Icon from './Icon.vue'
import './dashboard.css'

const rows = ref([])
const ready = ref(false)
const trouble = ref('')
const notice = ref('')
const loading = ref(false)
const cancelling = ref('')
const pending = ref(false)
const tab = ref('active')
const labels = Object.fromEntries(statuses.map(s => [s.id, s.title]))
const active = computed(() => rows.value.filter(r => !['cancelled', 'completed'].includes(r.status)))
const records = computed(() => tab.value === 'active' ? active.value : rows.value)
let epoch = 0

async function load() {
  const request = ++epoch
  if (user.value?.role !== 'patient') { rows.value = []; loading.value = false; return }
  loading.value = true
  trouble.value = ''
  try {
    const result = await api('/bookings')
    if (request === epoch) rows.value = result
  } catch (e) { if (request === epoch) trouble.value = e.message }
  finally { if (request === epoch) loading.value = false }
}
watch(() => user.value?.id, () => { cancelling.value = ''; rows.value = []; load() })
onMounted(async () => {
  try { await refreshSession(); await load() } catch (e) { trouble.value = e.message }
  finally { ready.value = true }
  window.addEventListener('focus', load)
})
onBeforeUnmount(() => { epoch++; window.removeEventListener('focus', load) })
async function logout() {
  if (pending.value) return
  pending.value = true
  try { await api('/logout', 'POST'); user.value = null; notice.value = ''; trouble.value = '' }
  catch (e) { trouble.value = e.message }
  finally { pending.value = false }
}
async function cancel(row) {
  if (pending.value) return
  pending.value = true
  trouble.value = ''; notice.value = ''
  try {
    const result = await api('/bookings/' + encodeURIComponent(row.id) + '/cancel', 'POST', { revision: row.revision })
    if (result.errors) throw new Error(Object.values(result.errors).join(' '))
    cancelling.value = ''
    await load()
    tab.value = 'all'
    notice.value = 'Запись отменена.'
  } catch (e) { const message = e.message; await load(); trouble.value = message }
  finally { pending.value = false }
}
</script>
<template>
  <div v-if="!ready" class="dash dash-message" role="status">Загружаем кабинет…</div>
  <DashboardAuth v-else-if="!user" />
  <section v-else-if="user.role === 'admin'" class="dash dash-message">
    <h1>Вы вошли как администратор</h1><RouterLink class="dash-primary" to="/demo">Открыть панель управления</RouterLink>
    <button class="dash-text" type="button" :disabled="pending" @click="logout">Выйти из аккаунта</button><p v-if="trouble" role="alert">{{ trouble }}</p>
  </section>
  <div v-else class="dash patient-page">
    <div class="dash-top"><div><p class="dash-eyebrow">Личный кабинет</p><h1>Мои записи</h1></div><div class="dash-user"><span class="dash-avatar">{{ user.name?.slice(0,1) }}</span><strong>{{ user.name }}</strong><button class="dash-text" :disabled="pending" @click="logout">Выйти</button></div></div>
    <p v-if="notice" class="dash-notice" role="status">{{ notice }}</p><p v-if="trouble" class="dash-error" role="alert">{{ trouble }} <button class="dash-text" @click="load">Обновить</button></p>
    <div class="patient-layout">
      <section>
        <div class="dash-tabs"><button :aria-pressed="tab === 'active'" @click="tab = 'active'">Активные <b>{{ active.length }}</b></button><button :aria-pressed="tab === 'all'" @click="tab = 'all'">Вся история <b>{{ rows.length }}</b></button></div>
        <p v-if="loading && !rows.length" role="status">Загружаем обращения…</p>
        <div v-else-if="!records.length && !trouble" class="dash-card dash-empty"><Icon name="clock" :size="30"/><h2>{{ tab === 'active' ? 'Пока нет активных записей' : 'Здесь появятся ваши обращения' }}</h2><p>Выберите услугу и отправьте заявку из этого аккаунта.</p><RouterLink class="dash-primary" to="/booking">Записаться на приём</RouterLink></div>
        <article v-for="row in records" :key="row.id" class="dash-card patient-record">
          <div class="dash-split"><p class="dash-eyebrow">Обращение от {{ new Date(row.created).toLocaleDateString('ru-RU') }}</p><span class="dash-status" :data-status="row.status">{{ labels[row.status] }}</span></div>
          <h2>{{ row.service }}</h2>
          <dl class="dash-defs"><div v-if="row.appointment"><dt>Назначенный визит</dt><dd>{{ dayLabel(row.appointment.day) }}, {{ row.appointment.time }}</dd></div><div v-if="!row.appointment && row.mode === 'wish'"><dt>Удобное время</dt><dd>{{ dayLabel(row.day) }}, {{ row.time }}</dd></div><div v-if="row.doctor"><dt>Врач</dt><dd>{{ row.doctor }}</dd></div><div v-if="row.teeth?.length"><dt>Выбранные зубы</dt><dd>{{ row.teeth.join(', ') }}</dd></div></dl>
          <DashboardHistory :entries="row.history" />
          <template v-if="!['cancelled','completed'].includes(row.status)">
            <button v-if="cancelling !== row.id" type="button" class="dash-text dash-danger" @click="cancelling = row.id">Отменить запись</button>
            <div v-else class="dash-confirm"><strong>Отменить эту запись?</strong><div><button class="dash-secondary" :disabled="pending" @click="cancelling = ''">Сохранить запись</button><button class="dash-text dash-danger" :disabled="pending" @click="cancel(row)">Да, отменить</button></div></div>
          </template>
        </article>
      </section>
      <aside class="dash-card patient-side"><p class="dash-eyebrow">Стоматология Мега Мед</p><h2>Планируете визит?</h2><p>Выберите услугу, врача и удобное время.</p><RouterLink class="dash-primary" to="/booking">Новая запись <Icon name="arrow" :size="16"/></RouterLink><div><Icon name="pin" :size="16"/> Беловежская ул., 57</div></aside>
    </div>
  </div>
</template>
