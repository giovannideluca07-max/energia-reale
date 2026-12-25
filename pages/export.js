import { createWidget, deleteWidget, widget, align } from '@zos/ui'
import { px } from '@zos/utils'
import { compute, exportDay } from '../lib/model'
import { qrRects } from '../lib/qrrects'

// Il widget QRCODE di sistema esce deformato sul T-Rex 3 Pro: il codice si disegna qui,
// su CANVAS oppure (secondo metodo) con semplici rettangoli.
Page({
  build() {
    let days = []
    try {
      days = compute(6).reverse()
    } catch (e) {
      console.log('esportazione: ' + e)
    }
    let index = 0
    let useCanvas = true
    let shown = []
    const add = (type, param) => {
      const w = createWidget(type, param)
      shown.push(w)
      return w
    }
    const label = (y, text, size) =>
      add(widget.TEXT, {
        x: px(83), y: px(y), w: px(300), h: px(32),
        text_size: px(size || 22), color: 0xffffff, align_h: align.CENTER_H, text,
      })
    const button = (x, y, w, text, click_func) =>
      add(widget.BUTTON, {
        x: px(x), y: px(y), w: px(w), h: px(46), radius: px(23),
        normal_color: 0x2a2a2a, press_color: 0x4a4a4a,
        color: 0xffffff, text_size: px(22), text, click_func,
      })

    const drawCode = (text) => {
      const { n, rects } = qrRects(text)
      const box = px(330)
      const x0 = px(68)
      const m = Math.floor(px(300) / n)
      const o = Math.floor((box - m * n) / 2)
      if (useCanvas) {
        const c = add(widget.CANVAS, { x: x0, y: x0, w: box, h: box })
        c.drawRect({ x1: 0, y1: 0, x2: box, y2: box, color: 0xffffff })
        for (const [x, y, w, h] of rects)
          c.drawRect({ x1: o + x * m, y1: o + y * m, x2: o + (x + w) * m, y2: o + (y + h) * m, color: 0x000000 })
      } else {
        add(widget.FILL_RECT, { x: x0, y: x0, w: box, h: box, color: 0xffffff })
        for (const [x, y, w, h] of rects)
          add(widget.FILL_RECT, { x: x0 + o + x * m, y: x0 + o + y * m, w: w * m, h: h * m, color: 0x000000 })
      }
    }

    const draw = () => {
      shown.forEach((w) => deleteWidget(w))
      shown = []
      if (!days.length) return label(216, 'Nessun dato')
      const d = days[index]
      label(30, d.key.slice(6) + '/' + d.key.slice(4, 6))
      try {
        drawCode(exportDay(d))
      } catch (e) {
        console.log('qr: ' + e)
        label(216, 'Prova l\'altro disegno')
      }
      if (days.length > 1)
        button(153, 404, 160, 'Altro giorno', () => {
          index = (index + 1) % days.length
          draw()
        })
      label(490, 'Il codice non si legge?')
      button(103, 530, 260, 'Cambia disegno', () => {
        useCanvas = !useCanvas
        draw()
      })
      add(widget.FILL_RECT, { x: 0, y: px(576), w: px(466), h: px(110), color: 0x000000 })
    }
    draw()
  },
})
