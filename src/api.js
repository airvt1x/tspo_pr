import { reactive, ref } from 'vue'
export const user = ref(null)
export const catalog = reactive({ services: [], doctors: [] })
export async function api(path, method = 'GET', body) {
  const response = await fetch('/api' + path, {
    method, headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await response.json()
  if (!response.ok && !data.errors) throw new Error(data.error || 'Ошибка сервера')
  return data
}
export async function refreshCatalog() {
  Object.assign(catalog, await api('/catalog'))
}
export async function refreshSession() {
  user.value = (await api('/session')).user
  return user.value
}
