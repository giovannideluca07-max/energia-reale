import { createWidget, deleteWidget, widget, align, text_style, prop } from '@zos/ui'
import { px } from '@zos/utils'
import { push } from '@zos/router'
import { queryPermission, requestPermission } from '@zos/app'
import { getAllAlarms, cancel } from '@zos/alarm'
import { start, stop, getAllAppServices } from '@zos/app-service'
import { BasePage } from '@zeppos/zml/base-page'
import { VERSION } from '../lib/version'
import { record } from '../lib/record'
import { compute, computeToday, addRating, daysToSend, exportDay, markSent } from '../lib/model'
import { dayKey, keyBefore, prune, readJson, writeJson } from '../lib/store'

const W = 466
const GREY = 0x9a9a9a
const colorOf = (e) => (e >= 60 ? 0x4cc38a : e >= 30 ? 0xf2b134 : 0xe5604d)

function text(y, size, color, str, x, w) {
  return createWidget(widget.TEXT, {
    x: px(x === undefined ? 40 : x),
    y: px(y),
    w: px(w === undefined ? W - 80 : w),
    h: px(Math.round(size * 1.4)),
    text_size: px(size),
    color,
    align_h: align.CENTER_H,
    align_v: align.CENTER_V,
    text_style: text_style.NONE,
    text: str,
  })
}

function rect(x, y, w, h, color, radius) {
  createWidget(widget.FILL_RECT, { x: px(x), y: px(y), w: px(w), h: px(h), radius: px(radius || 0), color })
}

const SERVICE = 'app-service/recorder'

// La doc chiama il campo `file`, l'esempio ufficiale funzionante `url`: li passa entrambi.
const target = (complete_func) => ({ file: SERVICE, url: SERVICE, param: 'action=start', complete_func })

// Esiti dell'avvio, mostrati in fondo alla pagina.
const diag = { P: '-', S: '-', R: '-', C: '-' }

function launch(version, done) {
  const code = start(
    target((info) => {
      diag.C = '' + (info && info.result)
      if (info && info.result) writeJson('servizio', { version, at: Date.now() }, false)
      done()
    })
  )
  diag.R = '' + code
  done()
}

// Avvia il servizio se non e' attivo; lo riavvia dopo un aggiornamento o se non registra piu'.
function startRecorder(healthy, done) {
  getAllAlarms().forEach((id) => cancel(id)) // sveglie delle versioni fino alla 1.1.4
  const version = VERSION
  const list = getAllAppServices() || []
  diag.S = '' + list.length
  const running = list.some((f) => ('' + f).indexOf('recorder') >= 0)
  const info = readJson('servizio')
  const recent = info && Date.now() - info.at < 20 * 60000
  if (running && info && info.version === version && (healthy || recent)) return done()
  if (running) stop(target(() => launch(version, done)))
  else launch(version, done)
}

function askAndStart(healthy, done) {
  const permissions = ['device:os.bg_service']
  const p = queryPermission({ permissions })
  diag.P = '' + (p && p[0])
  if (p && p[0] === 2) return startRecorder(healthy, done)
  requestPermission({
    permissions,
    callback: (r) => {
      diag.P += '>' + (r && r[0])
      if (r && r[0] === 2) startRecorder(healthy, done)
      else done()
    },
  })
  done()
}

function diagText() {
  const v = readJson('svc')
  const seen = v ? ' V' + clock(v.m) + (v.err ? ' ' + v.err : '') : ' V-'
  return 'P' + diag.P + ' S' + diag.S + ' R' + diag.R + ' C' + diag.C + seen
}

const clock = (m) => Math.floor(m / 60) + ':' + (m % 60 < 10 ? '0' : '') + (m % 60)

// Stato basato sulle registrazioni avvenute davvero, non su quelle programmate.
function recorderStatus(d) {
  const { s, n } = d
  if (s.bg) return { ok: n - s.bgLast <= 60, text: s.bg + ' registrazioni, ultima ' + clock(s.bgLast) }
  const info = readJson('servizio')
  const waiting = !info || Date.now() - info.at < 20 * 60000 || n < 20
  return { ok: waiting, text: waiting ? 'Registrazione in avvio' : 'Registrazione non funziona' }
}

// L'apertura e' divisa in passi: prima l'ultimo valore noto, poi letture, calcolo e resto della pagina.
Page(BasePage({
  build() {
    this.gauge = []
    this.open = true
    const seen = readJson('vista')
    const known = seen && seen.key === dayKey(new Date())
    if (known) this.drawGauge(seen, 'aggiorno...')
    else this.drawGauge(null, 'leggo i dati...')
    this.steps([() => this.load(known)])
  },

  onDestroy() {
    this.open = false
  },

  steps(list) {
    const next = () => {
      if (!this.open || !list.length) return
      setTimeout(() => {
        if (!this.open) return
        try {
          list.shift()()
        } catch (e) {
          console.log('pagina: ' + e)
          diag.R = '' + e
          if (this.diag) this.diag.setProperty(prop.TEXT, diagText())
        }
        next()
      }, 20)
    }
    next()
  },

  load(known) {
    let d = null
    this.steps([
      () => record(),
      () => {
        d = computeToday()
      },
      () => {
        if (!d) {
          if (!known) this.drawGauge(null, 'nessun dato: controlla i permessi')
          return
        }
        const { energy, charged, drained } = d.r
        const view = { key: d.key, energy, charged, drained }
        this.drawGauge(view)
        this.steps([
          () => this.drawChart(d),
          () => this.drawCalories(d),
          () => this.drawRating(d),
          () => this.drawStatus(d),
          () => {
            askAndStart(recorderStatus(d).ok && !!d.s.bg, () => {
              if (this.diag) this.diag.setProperty(prop.TEXT, diagText())
            })
          },
          () => {
            writeJson('vista', view, false)
            prune(keyBefore(d.key, 30))
          },
          () => {
            const text = exportDay(d)
            d = null // libera memoria prima dell'invio
            this.sendDays(text, view.key)
          },
        ])
      },
    ])
  },

  // Manda al telefono oggi e poi, uno alla volta, i giorni che mancano.
  sendDays(text, key) {
    const say = (t) => this.open && this.phone && this.phone.setProperty(prop.TEXT, 'Telefono: ' + t)
    const send = (key, text) => this.request({ method: 'giorno', params: { key, text } }, { timeout: 15000 })
    const left = daysToSend()
    const next = () => {
      if (!this.open) return
      if (!left.length) return say('aggiornato')
      const ago = left.shift()
      setTimeout(() => {
        if (!this.open) return
        try {
          const day = compute(ago, ago)
          if (!day) return next()
          const k = day.key
          send(k, exportDay(day)).then(() => {
            markSent(k, ago)
            next()
          }, fail)
        } catch (e) {
          fail(e)
        }
      }, 200)
    }
    const fail = (e) => {
      console.log('invio: ' + e)
      say('non collegato, riprovo alla prossima apertura')
    }
    say('invio...')
    send(key, text).then(next, fail)
  },

  // v: valori da mostrare, null se non ancora noti
  drawGauge(v, note) {
    this.gauge.forEach((w) => deleteWidget(w))
    const e = v ? Math.round(v.energy) : 0
    const arc = { x: px(33), y: px(33), w: px(400), h: px(400), radius: px(200), line_width: px(18) }
    const ring = (end, color) =>
      createWidget(widget.ARC, Object.assign({ start_angle: 135, end_angle: end, color }, arc))
    this.gauge = [ring(405, 0x2a2a2a)]
    if (e > 0) this.gauge.push(ring(135 + 2.7 * e, colorOf(e)))
    this.gauge.push(text(98, 26, GREY, 'Energia'), text(130, 120, 0xffffff, v ? '' + e : '--'))
    if (v) this.gauge.push(text(300, 24, 0xffffff, '+' + Math.round(v.charged) + '   −' + Math.round(v.drained)))
    this.gauge.push(text(334, 20, GREY, note || 'ricarica e consumo di oggi', 110, 246))
  },

  drawChart({ r, n }) {
    // 2. Andamento, una barra ogni 30 minuti
    text(470, 26, 0xffffff, 'Andamento di oggi')
    const x0 = 53
    const y0 = 660
    rect(x0, y0, 360, 2, 0x444444)
    for (let b = 0; b < 48 && b * 30 < n; b++) {
      const v = r.curve[Math.min(n, b * 30 + 30) - 1]
      const h = Math.max(2, Math.round(v * 1.3))
      rect(x0 + b * 7.5, y0 - h, 5, h, colorOf(v), 2)
    }
    for (let i = 0; i < 5; i++) text(668, 18, GREY, '' + i * 6, x0 - 20 + i * 90, 40)
  },

  drawCalories({ r }) {
    // 3. Calorie
    text(730, 26, 0xffffff, 'Calorie')
    text(774, 48, 0xffffff, '' + Math.round(r.active), 43, 190)
    text(774, 48, 0xffffff, '' + Math.round(r.total), 233, 190)
    text(838, 20, GREY, 'attive', 43, 190)
    text(838, 20, GREY, 'totali', 233, 190)
    text(880, 22, GREY, 'Zepp segna ' + r.zepp)
    text(912, 22, GREY, r.steps + ' passi')
  },

  drawRating({ r }) {
    // 4. Come ti senti: serve a calibrare
    text(980, 26, 0xffffff, 'Quanta energia senti?')
    const note = text(1100, 20, GREY, '1 = esausto, 5 = al massimo')
    const energy = r.energy
    let sent = false
    for (let i = 1; i <= 5; i++)
      createWidget(widget.BUTTON, {
        x: px(33 + (i - 1) * 82),
        y: px(1026),
        w: px(72),
        h: px(64),
        radius: px(18),
        normal_color: 0x2a2a2a,
        press_color: 0x4a4a4a,
        color: 0xffffff,
        text_size: px(30),
        text: '' + i,
        click_func: () => {
          if (sent) return
          sent = true
          addRating(i, energy)
          note.setProperty(prop.TEXT, 'Salvato: ' + i)
          setTimeout(() => this.open && this.resend(), 100)
        },
      })
  },

  // Dopo un voto: rimanda oggi, che ora lo contiene.
  resend() {
    try {
      const d = compute(0)
      if (d) this.sendDays(exportDay(d), d.key)
    } catch (e) {
      console.log('invio: ' + e)
    }
  },

  drawStatus(d) {
    const { r } = d
    // 5. Stato ed esportazione
    const status = recorderStatus(d)
    text(1160, 20, status.ok ? GREY : 0xe5604d, status.text)
    text(1190, 20, GREY, 'Battito presente: ' + Math.round(r.coverage * 100) + '%')
    this.phone = text(1332, 20, GREY, 'Telefono: in attesa')
    this.diag = text(1394, 18, GREY, diagText())
    text(1362, 20, GREY, 'Versione ' + VERSION)
    if (!d.profile.complete) text(1220, 20, 0xf2b134, 'Completa il profilo in Zepp')
    createWidget(widget.BUTTON, {
      x: px(113),
      y: px(1262),
      w: px(240),
      h: px(64),
      radius: px(32),
      normal_color: 0x2a2a2a,
      press_color: 0x4a4a4a,
      color: 0xffffff,
      text_size: px(26),
      text: 'Esporta QR',
      click_func: () => push({ url: 'pages/export' }),
    })
    rect(0, 1426, W, 90, 0x000000)
  },
}))
