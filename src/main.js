import { createApp, h, nextTick } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import '@fontsource-variable/manrope'
import './site.css'
import './editorial.css'
import App from './App.vue'
import { catalog, refreshCatalog, refreshSession } from './api.js'
import Account from './Account.vue'
import './studio.css'
import Doctor from './Doctor.vue'
import Home from './Home.vue'
import Info from './Info.vue'
import Service from './Service.vue'
import Booking from './Booking.vue'
import Admin from './Admin.vue'

import { track } from './contact.js'
document.addEventListener('click', e => {
  if (e.target.closest?.('a[href^="tel:"]')) track('phone')
})
const routes = [
  { path: '/', component: Home, meta: { title: 'Стоматология на Беловежской' } },
  { path: '/services', component: Info, props: { page: 'services' }, meta: { title: 'Услуги' } },
  { path: '/services/:slug', component: Service, props: route => ({
    service: catalog.services.find(item => item.slug === route.params.slug),
  }), meta: { title: 'Услуга' } },
  { path: '/account', component: Account, meta: { title: 'Личный кабинет' } },
  { path: '/doctors/:id', component:Doctor, props:route=>({doctor:catalog.doctors.find(d=>d.id===route.params.id)}), meta:{ title:'Врач' } },
  { path: '/about', component: Info, props: { page: 'about' }, meta: { title: 'О клинике' } },
  { path: '/contacts', component: Info, props: { page: 'contacts' }, meta: { title: 'Контакты' } },
  { path: '/booking', component: Booking, props: route => ({
    services: catalog.services, service: catalog.services.find(item => item.slug === route.query.service)?.title || '',
  }), meta: { title: 'Запись на приём' } },
  { path: '/demo', component: Admin, meta: { title: 'Экран администратора' } },
  { path: '/:pathMatch(.*)*', component: Info, props: { page: 'missing' }, meta: { title: 'Страница не найдена' } },
]
const router = createRouter({
  history: createWebHistory(), routes,
  scrollBehavior(to, from, savedPosition) {
    return savedPosition || (to.hash ? { el: to.hash, top: 16 } : { top: 0 })
  },
})
router.afterEach(async (to, from) => {
  if (!from.matched.length && !['/demo','/account'].includes(to.path)) track('visit')
  if (to.path.startsWith('/services')) track('services')
  if (to.path==='/booking') track('form')
  document.title = to.meta.title + ' — Мега Мед'
  if (from.matched.length) {
    await nextTick()
    document.getElementById('main')?.focus({ preventScroll: true })
  }
})
Promise.all([refreshCatalog(), refreshSession()]).then(() => {
  createApp({ render: () => h(App) }).use(router).mount('#app')
}).catch(() => {
  document.getElementById('app').textContent = 'Сервер недоступен. Запустите «Мега Мед.cmd» и обновите страницу.'
})
