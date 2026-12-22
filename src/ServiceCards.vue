<script setup>
import { catalog } from './api.js'
import Icon from './Icon.vue'
const drawings = {
  therapy:'M11 8c5-4 9 1 13 0 9-4 15 2 12 11-2 5-2 15-6 15-3 0-2-11-6-11s-3 11-6 11c-4 0-4-10-6-15-2-5-3-8-1-11ZM20 15h8m-4-4v8',
  hygiene:'M7 34 31 10l5 5-24 24H7Zm14-14-6-6 2-2 6 6m1-1-6-6 2-2 6 6m1-1-6-6 2-2 6 6M10 31l5 5',
  whitening:'M22 8c-5 0-6-3-11 0-7 5 0 14 1 22 2 11 5 9 7 0 2-9 5-8 7 0 2 10 5 9 7-1l2-7M33 3c1 7 2 9 9 10-7 1-8 3-9 10-1-7-2-9-9-10 7-1 8-3 9-10Z',
  prosthetics:'M12 19 9 10l8 3 6-7 6 7 8-3-3 9Zm5 4h12l-2 13-4 5-4-5Zm0 5 12-2m-11 7 10-2m-9 6 8-2',
}
</script>
<template>
  <div class="directory">
    <RouterLink v-for="item in catalog.services" :key="item.slug" class="entry" :to="'/services/'+item.slug" view-transition>
      <svg aria-hidden="true" viewBox="0 0 46 46" width="46" height="46" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path :d="drawings[item.slug] || drawings.therapy" /></svg>
      <div><h3 :style="{viewTransitionName:'service-'+item.slug}">{{ item.title }}</h3><p>{{ item.summary }}</p></div>
      <strong v-if="item.price && item.price !== 'Уточняет администратор'">{{ item.price }}</strong>
      <Icon name="up" :size="20"/>
    </RouterLink>
    <p v-if="!catalog.services.length">Список услуг обновляется. Уточните доступные направления у администратора.</p>
  </div>
</template>
<style scoped>
.directory { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:0 4%; }
.entry { display:flex; align-items:center; gap:18px; padding:24px 4px; border-top:1px solid var(--line); }
.entry svg { color:var(--green); transition:transform .23s; }
.entry svg:last-child {margin-left:auto}
.entry:hover svg:last-child {transform:translate(3px,-3px)}
.entry:hover h3 {color:var(--green)}
.entry h3 {font-size:clamp(20px,1.65vw,27px); letter-spacing:-.04em; font-weight:640; line-height:1.22; overflow-wrap:anywhere;}
.entry div {min-width:0}
.entry p {font-size:14px;color:var(--muted);margin-top:7px;line-height:1.55}
.entry strong {color:var(--green);font-size:14px;overflow-wrap:anywhere;max-width:28%}
@media(max-width:970px){.directory{grid-template-columns:1fr}}
@media(max-width:520px){.entry{gap:10px;display:grid;grid-template-columns:32px 1fr 20px}.entry svg:first-child{width:32px}.entry strong{grid-column:2;max-width:100%}.entry svg:last-child{grid-column:3;grid-row:1}}
</style>
