<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { Scene, PerspectiveCamera, WebGLRenderer, MeshStandardMaterial, DirectionalLight, HemisphereLight, MathUtils } from 'three'
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js'

const canvas = ref(null)
const fallback = ref(false)
const paused = ref(false)
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
let renderer, tooth, observer, visibility
let visible = true
let frame = 0
let drag = null
let yaw = -.56
let pitch = .16
let previous = 0
let tilt = 0
let offset = 0
const scene = new Scene()
const camera = new PerspectiveCamera(35, 1, .1, 10)

// Плавное сопряжение поверхностей коронки и корней.
function union(a, b, width) {
  const overlap = Math.max(width - Math.abs(a - b), 0)
  return Math.min(a, b) - overlap * overlap / (4 * width)
}
function molar() {
  const size = 72
  const material = new MeshStandardMaterial({ color: 0xfffcf4, roughness: .26 })
  const mesh = new MarchingCubes(size, material, false, false, 46000)
  mesh.isolation = 0
  const cusps = [[-.25,.49,.21,.23],[.22,.47,.23,.22],[-.21,.47,-.21,.21],[.23,.49,-.22,.235]]
  // Для каждого корня заданы координаты основания, кончика и его высота.
  const roots = [
    [-.22,  .19, -.39,  .32, -.71],
    [ .22,  .19,  .36,  .31, -.65],
    [-.22, -.19, -.37, -.32, -.81],
    [ .22, -.19,  .39, -.33, -.77],
  ]
  for (let j = 0; j < size; j++) {
    const y = 2*j/size-1
    const t = MathUtils.clamp((.12-y)/.86, 0, 1)
    const radius = .52 - .085*MathUtils.smoothstep(.33-y,0,.4)
    for (let k = 0; k < size; k++) {
      const z = 2*k/size-1
      for (let i = 0; i < size; i++) {
        const x = 2*i/size-1
        const flank = (x**4 + (z*1.08)**4)**.25 - radius
        const cap = Math.abs(y-.303) - .302
        const a = flank+.165
        const b = cap+.165
        let distance = Math.min(Math.max(a,b),0) + Math.sqrt(Math.max(a,0)**2 + Math.max(b,0)**2) - .165
        if (y > .15) {
          for (const [cx, cy, cz, r] of cusps) {
            const d = Math.sqrt((x-cx)**2+(y-cy)**2+((z-cz)*1.03)**2)-r
            distance = union(distance,d,.072)
          }
          // Борозды между буграми коронки.
          const line = Math.min(Math.abs(x+.03*Math.sin(10*z)), Math.abs(z+.025*Math.sin(12*x)))
          distance += .037*Math.exp(-900*line*line)*MathUtils.smoothstep(y,.5,.61)
        }
        if (y < .34) {
          for (const [sx,sz,ex,ez,tip] of roots) {
            const dx = x - sx - (ex-sx)*t + .025*Math.sin(t*5)
            const dz = z - sz - (ez-sz)*t
            const dy = y - MathUtils.clamp(y,tip,.11)
            const d = Math.sqrt(dx*dx+dz*dz*.84+dy*dy) - (.198-.145*t)
            distance = union(distance,d,.14)
          }
        }
        mesh.field[i+size*(j+size*k)] = -distance
      }
    }
  }
  mesh.update()
  mesh.rotation.order = 'ZXY'
  return mesh
}
function schedule() {
  if (renderer && visible && !frame && !fallback.value) frame = requestAnimationFrame(render)
}
function render(time) {
  frame = 0
  const animate = !paused.value && !reduced.matches && !drag
  if (animate) yaw += Math.min(time-previous,50)*.00022
  previous = time
  const target = animate ? tilt + Math.min(window.scrollY / 1800,.32) : 0
  offset += (target - offset) * .1
  tooth.rotation.set(pitch + offset, yaw, -.18)
  renderer.render(scene,camera)
  if (animate) schedule()
}
function rotate(dx,dy) {
  yaw += dx
  pitch = MathUtils.clamp(pitch+dy, -1.35,1.35)
  schedule()
}
function start(event) {
  if (drag || event.button !== 0) return
  canvas.value.setPointerCapture(event.pointerId)
  drag = event
}
function move(event) {
  if (!drag && event.pointerType === 'mouse') {
    tilt = (event.offsetY / canvas.value.clientHeight - .5) * .35
    return
  }
  if (drag?.pointerId !== event.pointerId) return
  rotate((event.clientX-drag.clientX)*.013,(event.clientY-drag.clientY)*.008)
  drag = event
}
function end() { drag = null; schedule() }
function toggle() { paused.value = !paused.value; schedule() }
function keyboard(event) {
  const angles = { ArrowRight:[.22,0],ArrowLeft:[-.22,0],ArrowUp:[0,-.18],ArrowDown:[0,.18] }
  if (!Object.hasOwn(angles,event.key)) return
  event.preventDefault()
  rotate(...angles[event.key])
}
function updateMotion() { paused.value = reduced.matches; schedule() }
onMounted(() => {
  const element = canvas.value
  const context = element.getContext('webgl2',{ antialias:true, alpha:true })
  if (!context) { fallback.value = true; return }
  renderer = new WebGLRenderer({ canvas:element, context, alpha:true, antialias:true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.65))
  camera.position.z = 3.35
  tooth = molar()
  scene.add(tooth, new HemisphereLight(0xe4f6ff,0x5987a3,1.65))
  const key = new DirectionalLight(0xfff9f0,2.1)
  key.position.set(-3,4,3)
  const rim = new DirectionalLight(0xc9faff,2.8)
  rim.position.set(3,1,-2)
  scene.add(key,rim)
  observer = new ResizeObserver(([entry]) => {
    const {width,height} = entry.contentRect
    if (!width || !height) return
    renderer.setSize(width,height,false)
    camera.aspect = width/height
    camera.position.z = 3.35/Math.min(1,camera.aspect)
    camera.updateProjectionMatrix()
    schedule()
  })
  observer.observe(element)
  visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (!visible) { cancelAnimationFrame(frame); frame = 0 }
    schedule()
  })
  visibility.observe(element)
  reduced.addEventListener('change',updateMotion)
  updateMotion()
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  reduced.removeEventListener('change',updateMotion)
  observer?.disconnect()
  visibility?.disconnect()
  tooth?.geometry.dispose()
  tooth?.material.dispose()
  renderer?.dispose()
})
</script>
<template>
  <div class="molar">
    <div v-if="fallback" class="fallback"><img src="/mark.svg" alt="Мега Мед" /></div>
    <template v-else>
      <canvas ref="canvas" tabindex="0" role="img" aria-label="Трёхмерная модель моляра с четырьмя корнями. Вращайте перетаскиванием или клавишами со стрелками."
        @pointerdown="start" @pointermove="move" @pointerleave="tilt=0" @lostpointercapture="end" @keydown="keyboard" @webglcontextlost="fallback = true" />
      <div class="orbit"><span>360° · Вращайте зуб</span><button type="button" @click="toggle" :aria-label="paused ? 'Включить вращение' : 'Остановить вращение'">{{ paused ? '▶' : 'Ⅱ' }}</button></div>
    </template>
  </div>
</template>
<style scoped>
.molar { width:100%;height:100%;position:relative;isolation:isolate; }
.molar::before { content:'';position:absolute;inset:81% 18% 5%;background:radial-gradient(ellipse,#245f7b40,transparent 65%);z-index:-1; }
canvas { display:block;width:100%;height:100%;cursor:grab;touch-action:pan-y; }
canvas:active { cursor:grabbing; }
canvas:focus-visible { outline-offset:-6px; }
.orbit { display:flex;align-items:center;gap:12px;position:absolute;bottom:15px;right:22px;font-size:12px;color:#23495e; }
.orbit button { border:1px solid #769fab;background:#ffffffa8;border-radius:50%;width:36px;height:36px;cursor:pointer;color:inherit; }
.fallback {height:100%;display:grid;place-items:center}.fallback img {width:38%;}
@media(prefers-reduced-motion:reduce) { .orbit button {display:none;} }
@media(max-width:740px) { canvas {height:calc(100% - 38px)} .molar::before{inset:70% 18% 16%} .orbit {right:14px;bottom:8px;font-size:11px;}  }
</style>
