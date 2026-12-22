<script setup>
import { ref, computed } from 'vue'
import { catalog } from './api.js'
import { callMe, track } from './contact.js'
import Icon from './Icon.vue'
const service = defineModel({ type:String, default:'' })
const reasons = [
  ['Болит зуб','therapy'], ['Откололся зуб','therapy'], ['Хочу чистку','hygiene'],
  ['Хочу осветлить зубы','whitening'], ['Нет зуба','prosthetics'], ['Нужен осмотр',''], ['Хочу изменить улыбку',''], ['Сложно выбрать','']
]
const reason = ref('')
const item = computed(()=>catalog.services.find(s=>s.slug===service.value))
function choose([text,id]) {
  reason.value=text
  service.value=catalog.services.some(s=>s.slug===id) ? id : ''
  track('services')
}
function goToVisit() {
  const block = document.getElementById('visit')
  block?.scrollIntoView()
  block?.querySelector('select')?.focus({preventScroll:true})
}
</script>
<template>
  <section class="planner" id="planner">
    <h2>Что вас беспокоит?</h2>
      <div class="topics"><button v-for="r in reasons" :key="r[0]" :aria-pressed="reason===r[0]" @click="choose(r)">{{ r[0] }}<Icon name="up" :size="16"/></button></div>
      <div v-if="reason" :key="reason" class="result" aria-live="polite">
        <div><small>Направление для обсуждения с врачом</small><h3>{{ item?.title || 'Консультация' }}</h3></div>
        <a class="btn dark" href="#visit" @click.prevent="goToVisit">Выбрать врача и время</a>
        <button class="link-action" @click="callMe('Подбор',service)">Заказать звонок</button>
      </div>
  </section>
</template>
<style scoped>
.planner {margin:clamp(34px,5vw,76px) 0;scroll-margin-top:100px}
.result {display:flex;align-items:center;justify-content:space-between;gap:18px;flex-wrap:wrap}
h2 {font-size:clamp(28px,3.2vw,48px);font-weight:620;letter-spacing:-.055em}
.topics {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:26px}
.topics button {display:flex;align-items:center;text-align:left;justify-content:space-between;gap:6px;padding:18px;min-height:74px;background:white;border:1px solid var(--line);border-radius:14px;font-weight:650;transition:background .2s,color .2s}
.topics button:hover {border-color:var(--green)}
.topics svg {flex:none}
button[aria-pressed=true] {background:var(--ink);color:white}
.result {background:#e2f1f3;padding:22px;border-radius:16px;margin-top:14px}
h3 {font-size:clamp(20px,2vw,28px);letter-spacing:-.04em}
@media(max-width:980px){.topics{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:700px){.topics{gap:7px}.topics button{font-size:14px;padding:10px;overflow-wrap:anywhere}}
@media(prefers-reduced-motion:no-preference){.result{animation:lift-in .26s ease-out}}
</style>
