import { hours } from './visit.js'
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { api, catalog, refreshCatalog } from './api.js'

export function freeDoctor(records, doctorId, day, time) {
  return catalog.doctors.find(d => (!doctorId || d.id === doctorId) &&
    hours(d, day).includes(time) && !records.some(row =>
      (!row.doctorId || row.doctorId === d.id) &&
      row.appointment.day === day && row.appointment.time === time))
}

export function useSlots(onLoaded) {
  const records = ref([])
  const state = ref('loading')
  let version = 0

  async function refresh(reloadCatalog = true) {
    const current = ++version
    state.value = 'loading'
    try {
      const [slots] = await Promise.all([api('/slots'), reloadCatalog && refreshCatalog()])
      if (current !== version) return
      records.value = slots
      state.value = 'ready'
      onLoaded()
    } catch {
      if (current === version) state.value = 'error'
    }
  }

  onMounted(() => {
    refresh(false)
    window.addEventListener('focus', refresh)
  })
  onBeforeUnmount(() => {
    version++
    window.removeEventListener('focus', refresh)
  })
  return { records, state, refresh }
}
