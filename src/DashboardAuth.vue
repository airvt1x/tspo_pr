<script setup>
import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, user } from './api.js'
import Icon from './Icon.vue'
import './dashboard.css'

const props = defineProps({ admin: Boolean })
const route = useRoute()
const router = useRouter()
const register = ref(false)
const login = ref('')
const name = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)
watch(register, () => { error.value = ''; password.value = '' })

async function submit() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const payload = { login: login.value.trim(), password: password.value }
    if (register.value) payload.name = name.value.trim()
    const result = await api(register.value ? '/register' : '/login', 'POST', payload)
    user.value = result.user
    password.value = ''
    const next = route.query.next
    if (!props.admin && result.user.role === 'patient' && typeof next === 'string' && /^\/booking(?:\?|$)/.test(next)) {
      await router.push(next)
    }
  } catch (e) { error.value = e.message }
  finally { busy.value = false }
}
</script>
<template>
  <div class="dash auth-page">
    <div class="auth-layout">
      <aside class="auth-side">
        <p class="dash-eyebrow">Мега Мед</p>
        <h2>{{ admin ? 'Рабочее место клиники' : 'Ваш кабинет пациента' }}</h2>
        <p>{{ admin ? 'Расписание, заявки и справочники клиники в одном месте.' : 'Записывайтесь на приём, проверяйте время визита и следите за историей обращений.' }}</p>
        <div class="auth-decoration" aria-hidden="true"><i></i><i></i><i></i></div>
        <RouterLink to="/">Вернуться на сайт <Icon name="arrow" :size="16" /></RouterLink>
      </aside>
      <section class="auth-panel">
        <p class="dash-eyebrow">{{ admin ? 'Администратор' : 'Пациент' }}</p>
        <h1>{{ register ? 'Создать аккаунт' : 'Вход в кабинет' }}</h1>
        <form class="dash-form" @submit.prevent="submit">
          <label v-if="register">Ваше имя<input v-model.trim="name" required maxlength="80" autocomplete="name" /></label>
          <label>Логин<input v-model.trim="login" required autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="80" /></label>
          <label>Пароль<input v-model="password" type="password" required :minlength="register ? 8 : undefined" maxlength="128" :autocomplete="register ? 'new-password' : 'current-password'" /></label>
          <small v-if="register">Минимум 8 символов.</small>
          <p v-if="error" class="dash-error" role="alert">{{ error }}</p>
          <button type="submit" class="dash-primary" :disabled="busy">{{ busy ? 'Подождите…' : register ? 'Зарегистрироваться' : 'Войти' }} <Icon name="arrow" :size="17" /></button>
        </form>
        <div v-if="admin" class="auth-demo"><strong>Доступ для демонстрации</strong><span>Логин <code>admin</code></span><span>Пароль <code>MegaMed!2026</code></span></div>
        <button v-else type="button" class="dash-text" @click="register = !register">{{ register ? 'Уже есть аккаунт? Войти' : 'Зарегистрироваться' }}</button>
      </section>
    </div>
  </div>
</template>
