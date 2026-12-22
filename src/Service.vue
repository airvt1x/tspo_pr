<script setup>
import Schedule from './Schedule.vue'
import Info from './Info.vue'
import Crumbs from './Crumbs.vue'
import Icon from './Icon.vue'
defineProps({ service: { type: Object, required: false } })
</script>
<template>
  <Info v-if="!service" page="missing" />
  <article v-else class="frame inner-page">
    <Crumbs :title="service.title" service />
    <div class="detail-grid">
      <div class="detail-copy"><p class="eyebrow"><span></span>{{ service.category }}</p><h1 :style="{viewTransitionName:'service-'+service.slug}">{{ service.title }}</h1><p class="lead">{{ service.summary }}</p><div class="price-note"><small>Стоимость</small><strong>{{ service.price || 'Уточняет администратор' }}</strong></div>
        <p v-if="service.slug==='therapy'" class="cost-info">Стоимость лечения зависит от сложности случая и объёма работы. После осмотра врач сможет обсудить с вами план лечения и его стоимость.</p>
        <RouterLink class="btn dark" :to="{ path:'/booking', query:{ service: service.slug } }">Записаться на приём <Icon name="up" :size="18" /></RouterLink></div>
      <Schedule :service="service.slug" />
    </div>
    <div class="article-grid"><section><p class="eyebrow"><span></span>Об услуге</p><h2>Перед приёмом</h2><p>{{ service.detail }}</p></section><section v-if="service.questions?.length" class="questions"><h3>Что спросить у врача</h3><ul><li v-for="question in service.questions" :key="question">{{ question }}</li></ul></section></div>
  </article>
</template>

<style scoped>
.cost-info {color:var(--muted);line-height:1.55;margin-bottom:20px}
</style>
