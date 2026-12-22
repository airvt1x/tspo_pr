import express from 'express'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createApi } from './api.mjs'

const host = '127.0.0.1'
const port = Number(process.env.PORT || 4173)
const origin = 'http://' + host + ':' + port
const dist = fileURLToPath(new URL('./dist/', import.meta.url))
const app = express()
const api = createApi(process.env.CLINIC_DB || fileURLToPath(new URL('./data/clinic.sqlite', import.meta.url)))
app.disable('x-powered-by')
app.use((req, res, next) => {
  if (![host,'localhost'].includes(req.hostname)) return res.sendStatus(403)
  if (req.method !== 'GET' && req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) return res.sendStatus(403)
  res.set({
    'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  })
  next()
})
app.get('/demo-health', (req,res) => res.send('mega-med-sqlite'))
app.use('/api', express.json({ limit: '32kb' }), api, (req,res) => res.status(404).json({error:'Ресурс не найден'}))
app.use(express.static(dist, { index:false, redirect:false }))
app.get(['/', '/services', '/about', '/contacts', '/booking', '/demo', '/account'], (req,res) => res.sendFile(dist+'index.html'))
app.get('/doctors/:id', (req,res) => res.status(api.hasDoctor(req.params.id) ? 200 : 404).sendFile(dist+'index.html'))
app.get('/services/:slug', (req,res) => res.status(api.hasService(req.params.slug) ? 200 : 404).sendFile(dist+'index.html'))
app.use((req,res) => res.status(404).sendFile(dist+'index.html'))
app.use((err,req,res,next) => {
  if (res.headersSent) return next(err)
  res.status(err.status || 500).json({error:'Не удалось обработать запрос'})
})
function showSite() {
  if (process.argv.includes('--open')) spawn('explorer.exe',[origin],{detached:true,stdio:'ignore',windowsHide:true}).unref()
}
app.listen(port,host,async error => {
  if (error) {
    const active = await fetch(origin+'/demo-health',{signal:AbortSignal.timeout(1200)}).then(r=>r.text()).catch(()=>'')
    if (active === 'mega-med-sqlite') return showSite()
    console.error(error.message)
    process.exitCode = 1
    return
  }
  console.log('Мега Мед — '+origin)
  showSite()
})
