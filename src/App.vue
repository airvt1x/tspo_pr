<script setup>
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import QuickCall from './QuickCall.vue'
import Brand from './Brand.vue'
import Icon from './Icon.vue'
import { phone, phoneHref } from './content.js'
const route = useRoute()
const menuOpen = ref(false)
const menuButton = ref(null)
const links = [{ to: '/services', title: 'Услуги' }, { to: '/about', title: 'О клинике' }, { to: '/#patients', title: 'Пациентам' }, { to: '/contacts', title: 'Контакты' }, { to: '/account', title: 'Кабинет' }]
watch(() => route.fullPath, () => { menuOpen.value = false })
function closeMenu() {
  menuOpen.value = false
  menuButton.value?.focus()
}
</script>
<template>
  <a class="skip" href="#main">К содержанию</a>
  <header class="mast" @keydown.esc="closeMenu">
    <div class="mast-inner frame">
      <Brand />
      <nav class="desktop-nav" aria-label="Главное меню"><RouterLink v-for="link in links" :key="link.to" :to="link.to" :class="{ current: route.path.startsWith(link.to) }">{{ link.title }}</RouterLink></nav>
      <div class="mast-actions"><a class="call-top" :href="phoneHref"><Icon name="phone" :size="16" />{{ phone }}</a><RouterLink class="btn head-btn" to="/booking">Записаться <Icon name="up" :size="16" /></RouterLink><button ref="menuButton" class="menu-btn" aria-controls="mobile-menu" :aria-expanded="menuOpen" :aria-label="menuOpen ? 'Закрыть меню' : 'Открыть меню'" @click="menuOpen = !menuOpen"><Icon :name="menuOpen ? 'close' : 'menu'" /></button></div>
    </div>
    <nav v-if="menuOpen" id="mobile-menu" class="mobile-nav" aria-label="Мобильное меню"><RouterLink v-for="link in links" :key="link.to" :to="link.to" @click="menuOpen = false">{{ link.title }} <Icon name="arrow" /></RouterLink><a :href="phoneHref">{{ phone }} <Icon name="phone" /></a></nav>
  </header>
  <main id="main" tabindex="-1"><RouterView v-slot="{ Component }"><component :is="Component" :key="route.fullPath.split('#')[0]"  /></RouterView></main>
  <QuickCall />
  <footer class="footer"><div class="frame footer-inner"><Brand /><RouterLink to="/contacts">Москва, Беловежская ул., 57</RouterLink><a :href="phoneHref">{{ phone }}</a><RouterLink class="admin-link" to="/demo"><Icon name="grid" :size="15" /> Экран администратора</RouterLink></div></footer>
</template>
