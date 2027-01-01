import { Time } from '@zos/sensor'
import { sample, blockPath, readBlock, writeBlock, recordDay } from '../lib/record'
import { readJson, writeJson } from '../lib/store'

// Servizio continuo: un campione ogni 5 minuti, letture complete ogni 30.
// In background si puo' scrivere solo a schermo spento: i campioni restano in memoria e si riprova ogni minuto.
const time = new Time()
let blocks = {} // percorso -> { rows, dirty }
let starts = [] // ultimi avvii del servizio, per capire se il sistema lo interrompe
let lastSlot = -1
let dayDue = true
let error = ''

function add(x) {
  const path = blockPath(x)
  if (!blocks[path]) blocks[path] = { rows: readBlock(path), dirty: true }
  const b = blocks[path]
  b.rows = b.rows.filter((r) => r[0] !== x.row[0])
  b.rows.push(x.row)
  b.dirty = true
}

// Salva i blocchi modificati; quelli gia' chiusi si tolgono dalla memoria.
// Un blocco che non si riesce a scrivere non deve fermare gli altri: si riprova al minuto dopo.
function save() {
  const paths = Object.keys(blocks)
  const last = paths[paths.length - 1]
  let done = false
  for (const path of paths) {
    const b = blocks[path]
    if (b.dirty) {
      try {
        writeBlock(path, b.rows)
        b.dirty = false
        done = true
      } catch (e) {
        error = path.slice(-1) + ' ' + ('' + e).slice(0, 40)
      }
    }
    if (path !== last && !b.dirty) delete blocks[path]
  }
  // al massimo un giorno di campioni in attesa
  if (paths.length > 8) delete blocks[paths[0]]
  return done
}

function tick() {
  const m = time.getHours() * 60 + time.getMinutes()
  try {
    const slot = Math.floor(m / 5)
    const fresh = slot !== lastSlot
    if (fresh) {
      lastSlot = slot
      const x = sample(true)
      if (x) add(x)
      if (slot % 6 === 0 || m >= 1430) dayDue = true
    }
    const failed = error
    if (save()) {
      // un solo lavoro per minuto
    } else if (dayDue) {
      // in un minuto diverso dai campioni, per tenere brevi i passi
      recordDay()
      dayDue = false
    }
    if (fresh || error) {
      writeJson('svc', { m, err: error || failed, starts }, false)
      error = ''
    }
  } catch (e) {
    error = ('' + e).slice(0, 40)
  }
}

AppService({
  onInit() {
    const m = time.getHours() * 60 + time.getMinutes()
    try {
      const old = readJson('svc')
      starts = ((old && old.starts) || []).concat([[time.getDate(), m]]).slice(-6)
      writeJson('svc', { m, err: 'avvio', starts }, false)
    } catch (e) {
      error = 'avvio'
    }
    time.onPerMinute(tick)
    tick()
  },
})
