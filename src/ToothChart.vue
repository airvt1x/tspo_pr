<script setup>
const selected = defineModel({ type: Array, required: true })
const jaws = [
  { title: 'Верхняя челюсть', sides: [1, 2] },
  { title: 'Нижняя челюсть', sides: [4, 3] },
]
function toggle(number) {
  selected.value = selected.value.includes(number)
    ? selected.value.filter(item => item !== number)
    : [...selected.value, number].sort()
}
</script>

<template>
  <div class="teeth">
    <p>Выберите один или несколько зубов. Стороны указаны со стороны пациента.</p>
    <div v-for="jaw in jaws" :key="jaw.title">
      <h3>{{ jaw.title }}</h3>
      <div class="arches">
        <div v-for="(side, index) in jaw.sides" :key="side" class="quadrant">
          <small>{{ index ? 'Слева' : 'Справа' }}</small>
          <div class="tooth-row">
            <button v-for="n in 8" :key="n" type="button" :aria-label="'Зуб ' + side + n"
              :aria-pressed="selected.includes(String(side * 10 + n))" @click="toggle(String(side * 10 + n))">
              <svg viewBox="0 0 28 34" aria-hidden="true">
                <path d="M14 4C8 0 2 3 2 10c0 4 3 6 4 12 1 11 4 12 5 4 2-11 4-11 6 0 1 8 4 7 5-4 1-6 4-8 4-12 0-7-6-10-12-6Z" fill="currentColor" stroke="currentColor" stroke-width="1.5"/>
                <path d="M7 9q2-3 6-1" stroke="white" fill="none" stroke-linecap="round"/>
              </svg>
              {{ side }}{{ n }}
            </button>
          </div>
        </div>
      </div>
    </div>
    <button v-if="selected.length" class="mm-linkbtn" type="button" @click="selected = []">Снять выделение ({{ selected.length }})</button>
  </div>
</template>
<style scoped>
.teeth { padding:16px 0; color:#305566; font-size:14px; }
.teeth h3 { margin:18px 0 6px; font-size:15px; }
.arches { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
.tooth-row { display:flex; gap:2px; margin:5px 0; }
.quadrant:first-child .tooth-row { flex-direction:row-reverse; }
.tooth-row button { flex:1; padding:6px 1px; min-width:0; border:1px solid #c6dbdd; border-radius:6px; background:white; font-size:12px; transition:background .16s; }
.tooth-row button:hover { background:#e2f5f4; }
.tooth-row button[aria-pressed=true] { color:white; background:#08716e; }
.tooth-row svg { width:80%; display:block; margin:0 auto 4px; color:#568396; }
.tooth-row [aria-pressed=true] svg { color:#b0f3e7; }
.teeth > div:nth-child(2) svg { transform:rotate(180deg); }
@media(max-width:1050px) { .arches {grid-template-columns:1fr;} }
</style>
