<script setup>
defineProps({ entries: { type: Array, default: () => [] } })
function dateTime(iso) {
  return new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
</script>
<template>
  <details v-if="entries?.length" class="dash-history">
    <summary>История обращения <span>{{ entries.length }}</span></summary>
    <ol><li v-for="(entry, index) in [...entries].reverse()" :key="index"><time :datetime="entry.at">{{ dateTime(entry.at) }}</time><strong>{{ entry.text || entry.action }}</strong><span v-if="entry.appointment">{{ new Date(entry.appointment.day + 'T12:00:00').toLocaleDateString('ru-RU') }}, {{ entry.appointment.time }}</span></li></ol>
  </details>
</template>
