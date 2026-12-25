import { Time } from '@zos/sensor'
import { sample, flush, recordDay } from '../lib/record'

// Servizio continuo: un campione ogni 5 minuti, letture complete ogni 30.
// In background si puo' scrivere solo a schermo spento: i campioni restano in memoria e si riprova ogni minuto.
const time = new Time()
let pending = []
let lastSlot = -1
let dayDue = true

function tick() {
  try {
    const m = time.getHours() * 60 + time.getMinutes()
    const slot = Math.floor(m / 5)
    if (slot !== lastSlot) {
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
  } catch (e) {
    console.log('registratore: ' + e)
    if (pending.length > 300) pending = pending.slice(-300)
  }
}

AppService({
  onInit() {
    tick()
    time.onPerMinute(tick)
  },
})
