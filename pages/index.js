import { createWidget, widget, align, text_style, prop } from '@zos/ui'
import { px } from '@zos/utils'
import { push } from '@zos/router'
import { getPackageInfo, queryPermission, requestPermission } from '@zos/app'
import { set, getAllAlarms, REPEAT_MINUTE } from '@zos/alarm'
import { record } from '../lib/record'
import { compute, addRating } from '../lib/model'
import { dayKey, keyBefore, prune } from '../lib/store'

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

function startRecorder() {
  if (getAllAlarms().length) return true
  const id = set({
    url: 'app-service/recorder',
    time: Math.floor(Date.now() / 1000) + 60,
    repeat_type: REPEAT_MINUTE,
    repeat_period: 5,
    repeat_duration: 1,
    store: true,
  })
  return id !== 0
}

function askBackground() {
  const permissions = ['device:os.bg_service']
  if (queryPermission({ permissions })[0] !== 2) requestPermission({ permissions, callback() {} })
}

Page({
  build() {
    let recording = false
    try {
      askBackground()
      recording = startRecorder()
    } catch (e) {
      console.log('avvio registratore: ' + e)
    }
    let today = null
    try {
      record()
      const days = compute(2)
      today = days[days.length - 1]
    } catch (e) {
      console.log('calcolo: ' + e)
    }
    if (!today || today.key !== dayKey(new Date())) {
      text(200, 28, 0xffffff, 'Nessun dato leggibile')
      text(245, 22, GREY, 'Controlla i permessi dell\'app')
      return
    }
    this.draw(today, recording)
    prune(keyBefore(today.key, 30))
  },

  draw(d, recording) {
    const { r, n } = d
    const e = Math.round(r.energy)
    const c = colorOf(e)

    // 1. Energia
    const arc = { x: px(33), y: px(33), w: px(400), h: px(400), radius: px(200), line_width: px(18) }
    createWidget(widget.ARC, Object.assign({ start_angle: 135, end_angle: 405, color: 0x2a2a2a }, arc))
    if (e > 0)
      createWidget(widget.ARC, Object.assign({ start_angle: 135, end_angle: 135 + 2.7 * e, color: c }, arc))
    text(98, 26, GREY, 'Energia')
    text(130, 120, 0xffffff, '' + e)
    text(300, 24, 0xffffff, '+' + Math.round(r.charged) + '   −' + Math.round(r.drained))
    text(334, 20, GREY, 'ricarica e consumo di oggi', 110, 246)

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

    // 3. Calorie
    text(730, 26, 0xffffff, 'Calorie')
    text(774, 48, 0xffffff, '' + Math.round(r.active), 43, 190)
    text(774, 48, 0xffffff, '' + Math.round(r.total), 233, 190)
    text(838, 20, GREY, 'attive', 43, 190)
    text(838, 20, GREY, 'totali', 233, 190)
    text(880, 22, GREY, 'Zepp segna ' + r.zepp)
    text(912, 22, GREY, r.steps + ' passi')

    // 4. Come ti senti: serve a calibrare
    text(980, 26, 0xffffff, 'Quanta energia senti?')
    const note = text(1100, 20, GREY, '1 = esausto, 5 = al massimo')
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
          addRating(i, r.energy)
          note.setProperty(prop.TEXT, 'Salvato: ' + i)
        },
      })

    // 5. Stato ed esportazione
    text(1160, 20, recording ? GREY : 0xe5604d, recording ? 'Registrazione attiva' : 'Registrazione non attiva')
    text(1190, 20, GREY, 'Battito presente: ' + Math.round(r.coverage * 100) + '%')
    let version = ''
    try {
      version = getPackageInfo().version.name
    } catch (e) {
      console.log('versione: ' + e)
    }
    if (version) text(1350, 20, GREY, 'Versione ' + version)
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
    rect(0, 1390, W, 60, 0x000000)
  },
})
