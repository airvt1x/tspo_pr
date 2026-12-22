<script setup>
import { catalog } from './api.js'
import ServiceCards from './ServiceCards.vue'
import Icon from './Icon.vue'
import Crumbs from './Crumbs.vue'
import PatientGuide from './PatientGuide.vue'
import { mapsUrl, phone, phoneHref } from './content.js'
defineProps({ page: String })
const titles = { services: 'Услуги', about: 'О клинике', contacts: 'Контакты', missing: 'Страница не найдена' }
</script>
<template>
  <div class="frame inner-page">
    <Crumbs :title="titles[page]" />
    <template v-if="page === 'services'"><header class="page-title"><p class="eyebrow"><span></span>Стоматология</p><h1>Услуги клиники</h1><p class="lead">Выберите направление, чтобы узнать об услуге и записаться.</p></header><ServiceCards /></template>
    <template v-else-if="page === 'about'">
      <div class="detail-grid"><div class="detail-copy"><p class="eyebrow"><span></span>О клинике</p><h1>Мега Мед<br><em>на Беловежской</em></h1><p class="lead">Клиника находится в жилом квартале Можайского района. На Беловежской, 57 можно обратиться за лечением кариеса, профессиональной чисткой, отбеливанием и съёмным протезированием.</p><RouterLink class="btn dark" to="/services">Посмотреть услуги <Icon name="arrow" :size="17" /></RouterLink></div><aside class="location"><p>Москва · Можайский район</p><h2>Беловежская, 57</h2><p>Первый этаж, вход с улицы</p><a class="btn pale" :href="mapsUrl + 'gallery/'" target="_blank" rel="noopener noreferrer">Фото клиники на Яндекс Картах <Icon name="up" :size="16" /></a></aside></div>
      <div class="visit-band"><div><p class="eyebrow"><span></span>Опыт пациентов</p><h2>5,0 на Яндекс Картах</h2><p>208 оценок на 7 декабря 2026 года</p></div><a class="btn pale" :href="mapsUrl + 'reviews/'" target="_blank" rel="noopener noreferrer">Читать отзывы <Icon name="up" :size="17" /></a></div>
      <section class="specialists"><h2>Специалисты · учебные профили</h2>
        <RouterLink v-for="d in catalog.doctors" :key="d.id" :to="'/doctors/'+d.id">{{ d.name }} · {{ d.specialty }} <Icon name="up" :size="18"/></RouterLink>
      </section>
      <PatientGuide />
    </template>
    <template v-else-if="page === 'contacts'">
      <header class="page-title"><p class="eyebrow"><span></span>Мега Мед</p><h1>Контакты клиники</h1></header>
      <div class="contacts-grid"><section class="contact-box address-card"><p class="address-street">Беловежская улица</p><strong class="address-number">57</strong><p>Москва, Можайский район<br>Первый этаж · вход с улицы</p><a class="btn pale" :href="'https://yandex.ru/maps/?rtext=~'+encodeURIComponent('Москва, Беловежская улица, 57')+'&amp;rtt=mt'" target="_blank" rel="noopener noreferrer">Маршрут в Яндекс Картах <Icon name="up" :size="16" /></a></section><section class="contact-box"><Icon name="phone" :size="30" /><h2><a :href="phoneHref">{{ phone }}</a></h2><p>У администратора можно уточнить стоимость услуги и время визита.</p><h3>Городской телефон</h3><a href="tel:+74952492434">+7 (495) 249-24-34</a><br><RouterLink class="btn dark" to="/booking">Перейти к записи <Icon name="arrow" :size="17" /></RouterLink></section></div>
    </template>
    <div v-else class="page-title"><p class="eyebrow"><span></span>404</p><h1>Страница не найдена</h1><RouterLink class="btn dark" to="/">На главную <Icon name="arrow" /></RouterLink></div>
  </div>
</template>

<style scoped>
.specialists {margin:44px 0}
.specialists a {display:flex;align-items:center;justify-content:space-between;padding:18px 0;color:var(--green);border-bottom:1px solid var(--line);overflow-wrap:anywhere}
.location { background:#153d4b; color:white; border-radius:18px; padding:clamp(24px,4vw,65px); }
.location h2 { font-size:clamp(30px,3vw,52px);letter-spacing:-.05em;margin:12px 0; }
.location .btn {margin-top:28px;}
</style>
