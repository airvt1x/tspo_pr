<script setup>
defineProps({ name: String, size: { type: Number, default: 20 } })
const paths = {
  arrow: 'M4 12h15m-6-6 6 6-6 6', up: 'M5 19 19 5M6 5h13v13',
  down: 'M12 4v15m-6-6 6 6 6-6', pin: 'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  phone: 'm6 3 4 5-2 3a15 15 0 0 0 5 5l3-2 5 4c-.5 3-2.5 4-5 3C9 19 5 15 2.8 8 2 5.5 3 3.5 6 3Z',
  star: 'm12 2.5 2.9 5.9 6.5 1-4.7 4.5 1.1 6.5-5.8-3.1-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9Z',
  menu: 'M3 7h18M3 16h18', close: 'm5 5 14 14m0-14L5 19',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 6v6l4 2',
  chevron: 'm9 5 7 7-7 7', grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
}
</script>
<template><svg aria-hidden="true" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path :d="paths[name]" /></svg></template>
