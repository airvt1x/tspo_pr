import { shallowRef } from 'vue'
import { api } from './api.js'
export const request = shallowRef(null)
export const track = event => api('/events','POST',{event}).catch(()=>{})
export function callMe(source, service, doctor) {
  request.value = {source,service,doctor,id:crypto.randomUUID()}
  track('form')
}
