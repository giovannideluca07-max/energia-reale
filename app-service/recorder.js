import { Time } from '@zos/sensor'
import { sample, flush, recordDay } from '../lib/record'
import { writeJson } from '../lib/store'

// Servizio continuo: un campione ogni 5 minuti, letture complete ogni 30.
// In background si puo' scrivere solo a schermo spento: i campioni restano in memoria e si riprova ogni minuto.
const time = new Time()
let pending = []
let lastSlot = -1
let dayDue = true
let error = ''

function tick() {
  const m = time.getHours() * 60 + time.getMinutes()
  try {
    const slot = Math.floor(m / 5)
    const fresh = slot !== lastSlot
    if (fresh) {
      lastSlot = slot
      const x = sample(true)
      if (x) pending.push(x)
      if (slot % 6 === 0 || m >= 1430) dayDue = true
    }
    if (pending.length) {
      flush(pending)
      pending = []
    } else if (dayDue) {
      // in un minuto diverso dai campioni, per tenere brevi i passi
      recordDay()
      dayDue = false
    }
    if (fresh || error) {
      writeJson('svc', { m, err: error }, false)
      error = ''
    }
  } catch (e) {
    error = ('' + e).slice(0, 40)
    if (pending.length > 300) pending = pending.slice(-300)
  }
}

AppService({
  onInit() {
    try {
      writeJson('svc', { m: time.getHours() * 60 + time.getMinutes(), err: 'avvio' }, false)
    } catch (e) {
      error = 'avvio'
    }
    time.onPerMinute(tick)
    tick()
  },
})
