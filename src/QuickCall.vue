<script setup>
import { ref, watch, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { api, catalog } from './api.js'
import { validPhone } from './booking-model.js'
import { phoneHref } from './content.js'
import { request, callMe } from './contact.js'
import Icon from './Icon.vue'
const route = useRoute()
const dialog = ref(null), phone = ref(''), callback = ref(''), later = ref(false)
const askPrice = ref(false)
const pending = ref(false), saved = ref(null), error = ref(''), hint = ref(false)
let timer, dismissed = false
watch(() => route.fullPath, () => {
  dialog.value?.close()
  clearTimeout(timer)
  hint.value = false
  if (route.path.startsWith('/services') && !dismissed)
    timer = setTimeout(() => { if (!request.value && !dismissed) hint.value = true },45000)
},{immediate:true})
onUnmounted(()=>clearTimeout(timer))
watch(request, item => {
  if (!item) return
  dismissed = true
  hint.value = false
  error.value = phone.value = callback.value = ''
  askPrice.value = later.value = pending.value = false
  saved.value = null
  dialog.value.showModal()
},{flush:'post'})
async function submit() {
  const item = request.value
  if (pending.value || !item) return
  if (!validPhone(phone.value)) { error.value = 'Проверьте номер. Пример — +7 (000) 000-00-00'; return }
  pending.value = true
  try {
    const {id,source,service,doctor} = item
    const response = await api('/bookings','POST',{id,draft:{mode:'call',phone:phone.value,callback:later.value ? callback.value : '',
      source,askPrice:askPrice.value,service:service || 'Помогите выбрать услугу',doctor}})
    if (item !== request.value) return
    if (response.errors) error.value = Object.values(response.errors)[0]
    else saved.value = response.record
  } catch { if (item === request.value) error.value = 'Проверьте соединение и повторите отправку.' }
  finally { if (item === request.value) pending.value = false }
}
</script>
<template>
  <template v-if="!['/demo','/account','/booking'].includes(route.path)">
    <nav class="dock" aria-label="Быстрая связь">
      <a :href="phoneHref"><Icon name="phone" :size="17"/>Позвонить</a>
      <button @click="callMe('Мобильная панель',route.params.slug,route.params.id)">Заказать звонок</button>
      <RouterLink :to="{path:'/booking',query:{service:route.params.slug,doctor:route.params.id}}">Записаться</RouterLink>
    </nav>
    <aside v-if="hint" class="hint">
      <button class="close-x" aria-label="Скрыть" @click="hint=false;dismissed=true">×</button>
      <strong>Помочь с выбором врача?</strong>
      <button class="link-action" @click="callMe('Подсказка',route.params.slug)">Заказать звонок ↗</button>
    </aside>
  </template>
  <dialog ref="dialog" aria-labelledby="call-title" @close="request=null">
    <div v-if="request" class="call-content">
      <button type="button" class="close-x" aria-label="Закрыть" @click="dialog.close()">×</button>
      <p class="imprint"><i></i>Мега Мед · Демо</p>
      <template v-if="saved">
        <h2 id="call-title" role="status">Заявка сохранена</h2>
        <p>{{ saved.phone }} · {{ saved.callback ? saved.callback+' МСК' : 'Как можно скорее' }}</p>
        <p v-if="saved.askPrice">Тема звонка — стоимость услуги</p>
        <p>Заявка доступна в учебной админке. Клиника её не получит.</p>
        <button class="btn dark" @click="dialog.close()">Готово</button>
      </template>
      <form v-else @submit.prevent="submit">
        <h2 id="call-title">Заказать звонок</h2>
        <p>{{ catalog.services.find(s=>s.slug===request.service)?.title || 'Поможем выбрать услугу и время визита.' }}</p>
        <label>Телефон<input type="tel" autofocus required maxlength="30" autocomplete="off" placeholder="+7 (___) ___-__-__" v-model="phone" @input="error=''"></label>
        <button class="link-action" type="button" @click="phone='+7 (000) 000-00-00';error=''">Подставить тестовый номер</button>
        <label>Когда удобно говорить?<select v-model="later"><option :value="false">Как можно скорее</option><option :value="true">Указать удобное время</option></select></label>
        <label v-if="later">Время звонка по Москве<input type="time" v-model="callback" required></label>
        <label class="price-choice"><input v-model="askPrice" type="checkbox">Хочу уточнить стоимость</label>
        <p v-if="error" role="alert">{{ error }}</p>
        <small>Используйте тестовый номер. Заявка останется на локальном сервере. Реального звонка не будет.</small>
        <button class="btn dark" :disabled="pending">{{ pending ? 'Отправляем…' : 'Заказать звонок' }} <Icon name="arrow"/></button>
      </form>
    </div>
  </dialog>
</template>
<style scoped>
dialog,.hint { background:white;color:var(--ink);border:0;border-radius:22px;box-shadow:0 20px 70px #102e4433; }
dialog { width:min(440px,94vw);margin:auto;padding:0;max-height:92dvh; }
dialog::backdrop { background:#0f304768;backdrop-filter:blur(5px); }
.call-content {padding:clamp(22px,4vw,36px)}
.close-x { position:absolute;right:9px;top:7px;width:42px;height:42px;font-size:26px; }
h2 { font-size:clamp(25px,4vw,34px);letter-spacing:-.05em;margin:20px 0 10px; }
p,small {display:block;line-height:1.55;color:var(--muted);margin:10px 0}
label {display:block;font-weight:650;font-size:14px;margin:17px 0 6px}
input,select {display:block;width:100%;margin-top:7px;border-radius:10px;border:1px solid #aac3cb;color:inherit;background:white;font:inherit;font-size:16px;padding:12px}
.btn {width:100%;margin-top:10px}
.price-choice {display:flex;align-items:center;gap:10px;cursor:pointer}
.price-choice input {width:20px;height:20px;flex:none;margin:0;padding:0;accent-color:var(--green)}
[role=alert]{color:#a33221}
.hint {position:fixed;bottom:95px;right:3vw;padding:26px 46px 24px 20px;max-width:94vw;z-index:20}
.hint strong {display:block;margin-bottom:12px}
.dock {display:none}
@media(max-width:740px){
.dock {position:fixed;bottom:0;left:0;right:0;display:flex;align-items:center;justify-content:space-around;z-index:18;background:white;box-shadow:0 -4px 20px #142f4515;padding:8px 3px calc(8px + env(safe-area-inset-bottom));font-size:clamp(11px,3vw,14px);font-weight:700}
.dock a,.dock button {display:flex;gap:4px;align-items:center;min-height:44px;padding:0 5px}
.dock a:last-child {color:white;background:var(--green);border-radius:24px;padding:0 10px}
}
@media(prefers-reduced-motion:no-preference){dialog[open],.hint,.dock {animation:lift-in .26s ease-out}}
</style>
