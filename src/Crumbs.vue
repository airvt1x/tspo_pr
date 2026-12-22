<script setup>
defineProps({ title: String, service: Boolean })
</script>
<template><nav class="crumbs" aria-label="Хлебные крошки"><RouterLink to="/">Главная</RouterLink><span>/</span><template v-if="service"><RouterLink to="/services">Услуги</RouterLink><span>/</span></template><span aria-current="page">{{ title }}</span></nav></template>
