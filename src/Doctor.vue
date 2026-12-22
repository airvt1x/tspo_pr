<script setup>
import Schedule from './Schedule.vue'
import Info from './Info.vue'
import Crumbs from './Crumbs.vue'
defineProps({ doctor:Object })
</script>
<template>
  <Info v-if="!doctor" page="missing"/>
  <article v-else class="frame inner-page">
    <Crumbs :title="doctor.name"/>
    <div class="detail-grid">
      <div class="detail-copy">
        <p class="imprint"><i></i>Учебный профиль</p>
        <h1>{{ doctor.name }}</h1>
        <h2>{{ doctor.specialty }}</h2>
        <p class="lead">{{ doctor.bio }}</p>

      </div>
      <Schedule :doctor="doctor.id"/>
    </div>
  </article>
</template>
<style scoped>
h2 {font-size:clamp(20px,2vw,28px);margin-top:16px}
.detail-copy {overflow-wrap:anywhere;min-width:0}
</style>
