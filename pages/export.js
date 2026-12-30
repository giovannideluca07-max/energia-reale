import { createWidget, deleteWidget, widget, align } from '@zos/ui'
import { px } from '@zos/utils'
import { compute, exportDay, hasDay } from '../lib/model'
import { qrRects } from '../lib/qrrects'

// Il widget QRCODE di sistema esce deformato sul T-Rex 3 Pro: il codice si disegna qui,
// su CANVAS oppure (secondo metodo) con semplici rettangoli.
// Il lavoro e' diviso in passi brevi: tutto insieme, l'orologio si blocca.
const DAYS = 7
const CHUNK = 40

Page({
  build() {
    let ago = 0
    let useCanvas = true
    let shown = []
    let job = 0 // cambia a ogni nuovo disegno: i passi di quelli vecchi si fermano
    this.stop = () => job++

    const add = (type, param) => {
      const w = createWidget(type, param)
      shown.push(w)
      return w
    }
    const label = (y, text) =>
      add(widget.TEXT, {
        x: px(83), y: px(y), w: px(300), h: px(32),
        text_size: px(22), color: 0xffffff, align_h: align.CENTER_H, text,
      })
    const button = (x, y, w, text, click_func) =>
      add(widget.BUTTON, {
        x: px(x), y: px(y), w: px(w), h: px(46), radius: px(23),
        normal_color: 0x2a2a2a, press_color: 0x4a4a4a,
        color: 0xffffff, text_size: px(22), text, click_func,
      })
    const later = (id, f) =>
      setTimeout(() => {
        if (id !== job) return
        try {
          f()
        } catch (e) {
          console.log('esportazione: ' + e)
          // il motore lancia null quando finisce la memoria
          label(250, e === null ? 'Memoria piena: riapri l\'app' : 'Errore: ' + e)
        }
      }, 30)

    const drawCode = (id, { n, rects }) => {
      const box = px(330)
      const x0 = px(68)
      const m = Math.floor(px(300) / n)
      const o = Math.floor((box - m * n) / 2)
      let fill
      if (useCanvas) {
        const c = add(widget.CANVAS, { x: x0, y: x0, w: box, h: box })
        fill = (x, y, w, h, color) => c.drawRect({ x1: x, y1: y, x2: x + w, y2: y + h, color })
      } else fill = (x, y, w, h, color) => add(widget.FILL_RECT, { x: x0 + x, y: x0 + y, w, h, color })
      fill(0, 0, box, box, 0xffffff)
      let i = 0
      const step = () => {
        for (const end = Math.min(i + CHUNK * 4, rects.length); i < end; i += 4)
          fill(o + rects[i] * m, o + rects[i + 1] * m, rects[i + 2] * m, rects[i + 3] * m, 0x000000)
        if (i < rects.length) later(id, step)
        else controls()
      }
      step()
    }

    const controls = () => {
      button(153, 404, 160, 'Altro giorno', () => {
        let next = ago
        do next = (next + 1) % DAYS
        while (next !== ago && next !== 0 && !hasDay(next))
        ago = next
        draw()
      })
      label(490, 'Il codice non si legge?')
      button(103, 530, 260, 'Cambia disegno', () => {
        useCanvas = !useCanvas
        draw()
      })
      add(widget.FILL_RECT, { x: 0, y: px(576), w: px(466), h: px(110), color: 0x000000 })
    }

    const draw = () => {
      const id = ++job
      shown.forEach((w) => deleteWidget(w))
      shown = []
      label(216, 'Preparo il codice...')
      later(id, () => {
        const d = compute(ago, ago)
        if (!d) {
          label(250, 'Nessun dato')
          return controls()
        }
        const text = exportDay(d)
        const title = d.key.slice(6) + '/' + d.key.slice(4, 6)
        // da qui servono solo due testi: i dati del giorno si liberano
        later(id, () => {
          const code = qrRects(text)
          label(30, title)
          later(id, () => drawCode(id, code))
        })
      })
    }
    draw()
  },

  onDestroy() {
    if (this.stop) this.stop()
  },
})
