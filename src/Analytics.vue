<script setup>
import { ref, computed, onMounted } from 'vue'
import { api } from './api.js'
import { download } from './export.js'
const props = defineProps({rows:Array})
const events = ref({}), failed = ref(false)
onMounted(async()=>{try {events.value=await api('/events')} catch {failed.value=true}})
const stages = computed(()=>[
  ['Входы на сайт',events.value.visit || 0],
  ['Просмотры услуг и подбор',events.value.services || 0],
  ['Открытия форм',events.value.form || 0],
  ['Нажатия на номер',events.value.phone || 0]
])
const funnel = computed(()=>[
  ['Создано заявок',props.rows.length],
  ['Подтверждено',props.rows.filter(r=>r.status==='confirmed'||r.status==='completed'||r.history?.some(h=>h.status==='confirmed')).length],
  ['Завершено',props.rows.filter(r=>r.status==='completed').length]
])
function grouped(field) {
  const counts = new Map()
  props.rows.forEach(r=>{
    const key = r[field] || 'Без отметки'
    counts.set(key,(counts.get(key)||0)+1)
  })
  return [...counts].sort((a,b)=>b[1]-a[1])
}
</script>
<template>
  <article class="dash-card">
    <h2>Действия на сайте</h2>
    <p v-if="failed" role="alert">Счётчики временно недоступны</p>
    <template v-else>
      <p class="dash-subtle">С начала сбора статистики. Повторные действия учитываются, посетители не идентифицируются.</p>
      <div v-for="[label,n] in stages" :key="label" class="metric"><span>{{ label }}</span><b>{{ n }}</b></div>
    </template>
  </article>
  <article class="dash-card">
    <h2>От заявки до приёма</h2>
    <p>Доля завершённых визитов от всех заявок · {{ rows.length ? Math.round(100*funnel[2][1]/rows.length)+'%' : '—' }}</p>
    <div v-for="[label,n] in funnel" :key="label" class="dash-bar"><span>{{ label }}</span><meter :max="rows.length || 1" :value="n" :aria-label="label"/><b>{{ n }}</b></div>
  </article>
  <article v-for="field in ['service','source']" :key="field" class="dash-card">
    <h2>{{ field==='service' ? 'Заявки по услугам' : 'Откуда пришли заявки' }}</h2>
    <div v-for="[label,n] in grouped(field)" :key="label" class="metric"><span>{{ label }}</span><b>{{ n }}</b></div>
    <p v-if="!rows.length">Пока нет заявок</p>
  </article>
  <button class="dash-secondary" :disabled="!rows.length" @click="download(rows)">Скачать заявки для Excel (.xml)</button>
</template>
<style scoped>
.metric{display:flex;justify-content:space-between;gap:12px;padding:12px 0;border-bottom:1px solid var(--line);overflow-wrap:anywhere}
</style>
