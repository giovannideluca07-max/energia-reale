// Giorni conservati sul telefono (funzioni pure): { AAAAMMGG: testo ER3 } in JSON.
const KEEP = 90

export function readDays(json) {
  try {
    return JSON.parse(json) || {}
  } catch (e) {
    return {}
  }
}

export function addDay(json, key, text) {
  if (!/^\d{8}$/.test(key) || !parseDay(text)) throw new Error('giorno non valido')
  const days = readDays(json)
  days[key] = text
  for (const k of Object.keys(days).sort().slice(0, -KEEP)) delete days[k]
  return JSON.stringify(days)
}

const numbers = (t) => t.split('*').map(Number)
const groups = (t) => (t ? t.split('*').map((x) => x.split(':').map(Number)) : [])

// Legge il riassunto scritto da exportDay in lib/model.js.
export function parseDay(text) {
  const p = ('' + text).split('/')
  const grid = p[p.length - 1]
  if (!/^ER[23]$/.test(p[0]) || !/^[0-9A-F]{192}$/.test(grid)) return null
  const [active, total, zepp, steps] = numbers(p[3])
  const [n, samples] = numbers(p[4])
  const hours = []
  for (let h = 0; h < 24; h++) {
    const v = [0, 2, 4, 6].map((o) => parseInt(grid.substr(h * 8 + o, 2), 16))
    const past = h * 60 < n
    hours.push({
      hr: v[0] || null,
      stress: v[1] || null,
      steps: past ? v[2] * 100 : null,
      energy: past ? v[3] : null,
    })
  }
  return { key: p[1], active, total, zepp, steps, n, samples, sleep: groups(p[5]), ratings: groups(p[6]), hours }
}

// Valori di sintesi del giorno.
export function summary(d) {
  const e = d.hours.map((h) => h.energy).filter((x) => x !== null)
  const asleep = d.sleep.reduce((t, x) => t + x[1] - x[0], 0)
  return { best: e.length ? Math.max(...e) : null, last: e.length ? e[e.length - 1] : null, asleep }
}
