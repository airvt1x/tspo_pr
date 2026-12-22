<script setup>
import { defineAsyncComponent, ref, onMounted, onUnmounted } from 'vue'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { catalog } from './api.js'
import Planner from './Planner.vue'
import { callMe } from './contact.js'
import { dayLabel } from './booking-model.js'
function jumpToSchedule() {
  document.getElementById('visit')?.scrollIntoView()
  document.getElementById('quick-service')?.focus({preventScroll:true})
}
const nearest = ref(null)
const doctor = ref('')
const service = ref('')
const ToothScene = defineAsyncComponent(() => import('./ToothScene.vue'))
gsap.registerPlugin(ScrollTrigger)
const motion = gsap.matchMedia()
onMounted(() => {
  motion.add('(prefers-reduced-motion: no-preference)', () => {
    gsap.from('.spread-copy > *', { y: 18, opacity: 0, stagger: .07, duration: .48, ease: 'power3.out' })
    for (const section of document.querySelectorAll('.home .offerings, .home .clinic-story, .home .guide')) {
      gsap.from(section.children, { y: 22, opacity: 0, stagger: .09, duration: .5,
        scrollTrigger: { trigger: section, start: 'top 96%', once: true } })
    }
  })
})
onUnmounted(() => motion.revert())
import ServiceCards from './ServiceCards.vue'
import PatientGuide from './PatientGuide.vue'
import Icon from './Icon.vue'
import { mapsUrl } from './content.js'

import Schedule from './Schedule.vue'
</script>
<template>
  <div class="frame home">
    <section class="spread">
      <div class="spread-copy">
        <p class="imprint"><i></i>Москва · Беловежская, 57</p>
        <h1>Стоматология<br><em>на Беловежской</em></h1>
        <p class="spread-intro">Лечение, гигиена и восстановление зубов<br class="wide-break"> в Можайском районе Москвы.</p>
        <RouterLink v-if="nearest" class="earliest" :to="{path:'/booking',query:{...nearest,service:service || undefined}}"><Icon name="clock" :size="17"/> Ближайшее время · {{ dayLabel(nearest.day) }}, {{ nearest.time }} · Демо</RouterLink>
        <div class="spread-actions"><a class="btn dark" href="#visit" @click.prevent="jumpToSchedule">Выбрать время <Icon name="arrow" :size="17" /></a><button class="link-action" @click="callMe('Главная',service,doctor)">Заказать звонок</button></div>
      </div>
      <div class="tooth-stage"><ToothScene /></div>
    </section>
    <aside class="factline" aria-label="Информация о клинике">
      <RouterLink to="/contacts"><Icon name="pin" /><div><strong>Беловежская, 57</strong><small>Москва · первый этаж</small></div><Icon name="up" :size="14" /></RouterLink>
      <a :href="mapsUrl + 'reviews/'" target="_blank" rel="noopener noreferrer"><Icon name="star" /><div><strong>5,0 на Яндекс Картах</strong><small>208 оценок на 7 декабря 2026</small></div><Icon name="up" :size="14" /></a>
      <RouterLink to="/booking"><Icon name="clock" /><div><strong>Запись на приём</strong><small>Выбрать время или заказать звонок</small></div><Icon name="up" :size="14" /></RouterLink>
    </aside>
    <Planner v-model="service" />
    <section class="offerings">
      <div class="section-head"><div><p class="imprint"><i></i>Направления</p><h2>Чем мы можем помочь</h2></div><RouterLink class="line-link" to="/services">Все услуги <Icon name="arrow" :size="17" /></RouterLink></div>
      <ServiceCards />
    </section>
    <section id="visit" class="clinic-story">
      <div class="team">
        <p class="imprint"><i></i>Демо · вымышленные специалисты</p>
        <h2>Запланируйте визит</h2>
        <label for="quick-service">Услуга</label>
        <select id="quick-service" v-model="service">
          <option value="">Помогите выбрать услугу</option>
          <option v-for="item in catalog.services" :key="item.slug" :value="item.slug">{{ item.title }}</option>
        </select>
        <fieldset v-if="catalog.doctors.length">
          <legend>Предпочтения по врачу</legend>
          <label class="choice"><input type="radio" name="quick-doctor" v-model="doctor" value="">Любой специалист</label>
          <label v-for="doc in catalog.doctors" :key="doc.id" class="choice">
            <input type="radio" name="quick-doctor" v-model="doctor" :value="doc.id">
            <span>{{ doc.name }}<small>{{ doc.specialty }}</small></span>
          </label>
        </fieldset>
        <RouterLink v-if="doctor" class="link-action" :to="'/doctors/'+doctor">Профиль врача ↗</RouterLink>
        <RouterLink v-else class="link-action" to="/about">Клиника, врачи и отзывы ↗</RouterLink>
      </div>
      <Schedule @nearest="nearest=$event" :service="service" :doctor="doctor" />
    </section>
    <PatientGuide />
  </div>
</template>
