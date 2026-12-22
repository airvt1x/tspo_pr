<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { api, catalog } from './api.js'
import { dayLabel, statuses, modes, filterBookings } from './booking-model.js'
import { rub } from './visit.js'
import DashboardHistory from './DashboardHistory.vue'
const props = defineProps({ rows: Array, selected: String })
const emit = defineEmits(['reload'])
const search = ref('')
const filter = ref('')
const edit = ref(null)
const changed = ref({})
const revision = ref(0)
const busy = ref(false)
const draft = reactive({ status: 'new', day: '', time: '', note: '' })
const notice = ref('')
const labels = Object.fromEntries(statuses.map(s => [s.id,s.title]))
const modeLabels = Object.fromEntries(modes.map(m => [m.id,m.title]))
const filtered = computed(() => filterBookings(props.rows, filter.value, search.value))
function open(row) {
  edit.value = row.id
  revision.value = row.revision
  changed.value = {}
  Object.assign(draft,{ doctorId: row.doctorId || '', status: row.status, day: row.appointment?.day || '', time: row.appointment?.time || '', note: row.note || '' })
}
watch(() => props.selected, id => {
  const row = props.rows.find(item => item.id === id)
  if (row) { open(row); nextTick(() => document.getElementById('row-' + row.id)?.scrollIntoView({block:'start'})) }
}, { immediate:true })
function clearFilters() { filter.value = ''; search.value = '' }
async function save(row) {
  if (busy.value) return
  busy.value = true; notice.value = ''; changed.value = {}
  try {
    const result = await api('/bookings/' + encodeURIComponent(row.id), 'PATCH', { revision: revision.value, changes: { ...draft } })
    if (result.errors) {
      changed.value = result.errors
      emit('reload')
    } else {
      edit.value = null
      notice.value = 'Изменения сохранены.'
      emit('reload')
      await nextTick()
      document.getElementById('mm-open-' + row.id)?.focus({ preventScroll: true })
    }
  } catch (e) { changed.value = { save:e.message }; emit('reload') }
  finally { busy.value = false }
}
</script>
<template>
  <div class="dash-list">
    <div class="dash-controls"><label>Поиск по обращениям<input id="mm-search" v-model="search" type="search" placeholder="Имя, услуга или телефон"></label><label>Статус<select id="mm-filter" v-model="filter"><option value="">Все статусы</option><option v-for="s in statuses" :key="s.id" :value="s.id">{{ s.title }}</option></select></label></div>
    <p class="dash-subtle" role="status">Найдено: {{ filtered.length }} из {{ rows.length }}</p>
    <p v-if="notice" role="status" class="dash-notice">{{ notice }}</p>
    <section v-if="!filtered.length" class="dash-card dash-empty"><h2>{{ rows.length ? 'Нет совпадений' : 'Пока нет обращений' }}</h2><button v-if="rows.length" class="dash-text" @click="clearFilters">Сбросить фильтры</button><RouterLink v-else to="/booking" class="dash-secondary">Создать заявку</RouterLink></section>
    <article v-for="row in filtered" :id="'row-'+row.id" :key="row.id" class="dash-card dash-record">
      <div class="dash-split"><div><p class="dash-eyebrow">{{ modeLabels[row.mode] }} · {{ new Date(row.created).toLocaleDateString('ru-RU') }}</p><h2>{{ row.name }}</h2></div><span class="dash-status" :data-status="row.status">{{ labels[row.status] }}</span></div>
      <dl class="dash-defs"><div><dt>Услуга</dt><dd>{{ row.service }}</dd></div><div><dt>Телефон</dt><dd><a :href="'tel:'+row.phone.replace(/[^+0-9]/g,'')">{{ row.phone }}</a></dd></div>
        <div v-if="row.mode==='call'"><dt>Перезвонить</dt><dd>{{ row.callback ? row.callback+' МСК' : 'Как можно скорее' }}</dd></div>
        <div v-if="row.askPrice || row.source==='Уточнить стоимость'"><dt>Тема звонка</dt><dd>Уточнить стоимость</dd></div>
        <div v-if="row.source && row.source!=='Уточнить стоимость'"><dt>Источник</dt><dd>{{ row.source }}</dd></div>
        <div v-if="row.quote"><dt>{{ row.quote.demo ? 'Учебный расчёт' : 'Предварительно' }}</dt><dd>{{ row.quote.description }} · {{ rub(row.quote.total) }}</dd></div><div v-if="row.doctor"><dt>Врач</dt><dd>{{ row.doctor }}</dd></div><div v-if="row.appointment"><dt>Назначенный визит</dt><dd>{{ dayLabel(row.appointment.day) }}, {{ row.appointment.time }}</dd></div><div v-if="row.mode==='wish'"><dt>Пожелание пациента</dt><dd>{{ dayLabel(row.day) }}, {{ row.time }}</dd></div><div v-if="row.teeth?.length"><dt>Зубы</dt><dd>{{ row.teeth.join(', ') }}</dd></div></dl>
      <p v-if="row.note && edit!==row.id" class="dash-record-note"><strong>Заметка</strong> {{ row.note }}</p>
      <DashboardHistory :entries="row.history" />
      <button type="button" class="dash-secondary" :id="'mm-open-'+row.id" :aria-expanded="edit===row.id" @click="edit===row.id ? edit=null : open(row)">{{ edit===row.id ? 'Закрыть карточку' : 'Обработать заявку' }}</button>
      <form v-if="edit===row.id" id="mm-editor" class="dash-form dash-editor" @submit.prevent="save(row)">
        <div v-if="row.revision!==revision" class="dash-error" role="alert">Заявка изменилась. <button type="button" class="dash-text" @click="open(row)">Загрузить актуальную версию</button></div>
        <label>Врач<select id="mm-edit-doctor" v-model="draft.doctorId">
          <option value="">Любой свободный врач</option>
          <option v-for="d in catalog.doctors" :value="d.id" :key="d.id">{{ d.name }} · {{ d.specialty }}</option>
        </select></label>
        <label>Статус<select id="mm-edit-status"  v-model="draft.status"><option v-for="s in statuses" :key="s.id" :value="s.id">{{ s.title }}</option></select></label>
        <button v-if="row.mode==='wish'" type="button" class="dash-text" @click="draft.day=row.day; draft.time=row.time">Подставить пожелание пациента</button>
        <div class="dash-fields"><label>Дата визита<input id="mm-edit-day" v-model="draft.day" type="date" :required="draft.status==='confirmed'||!!draft.time" /></label><label>Время визита<input id="mm-edit-time" v-model="draft.time" type="time" :required="draft.status==='confirmed'||!!draft.day" /></label></div>
        <label>Заметка администратора<textarea id="mm-edit-note" v-model="draft.note" maxlength="2000" rows="3"></textarea></label>
        <div v-if="Object.keys(changed).length" class="dash-error" role="alert"><p v-for="(msg,k) in changed" :key="k">{{ msg }}</p></div>
        <button class="dash-primary" type="submit" :disabled="busy || row.revision!==revision">Сохранить изменения</button>
      </form>
    </article>
  </div>
</template>
