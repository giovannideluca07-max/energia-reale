import { getProfile, GENDER_FEMALE } from '@zos/user'
import { computeDay, PARAMS } from './engine'
import { heightCm } from './normalize'
import { loadDay } from './record'
import { dayKey, keyBefore, readJson, writeJson } from './store'

export function loadProfile(rest, vo2) {
  let u = {}
  try {
    u = getProfile() || {}
  } catch (e) {
    console.log('profilo: ' + e)
  }
  const age = u.age || 40
  return {
    age,
    complete: !!(u.age && u.height && u.weight),
    height: heightCm(u.height) || 175,
    weight: u.weight || 75,
    male: u.gender !== GENDER_FEMALE,
    rest: rest >= 30 && rest <= 110 ? rest : 60,
    max: 208 - 0.7 * age,
    vo2max: vo2 >= 15 && vo2 <= 90 ? vo2 : 42,
  }
}

export function sleepOf(s) {
  let out = []
  for (const x of (s && s.sleep) || []) out = out.concat(x.segs)
  return out.concat((s && s.naps) || [])
}

// Da aumentare quando cambiano le formule: fa ricalcolare i giorni recenti.
const MODEL = 3

export function hasDay(ago) {
  return !!readJson('s_' + keyBefore(dayKey(new Date()), ago))
}

// Ricalcola da `days` a `last` giorni fa (0 = oggi) e restituisce l'ultimo, o null se non ha dati.
// Un giorno alla volta: la memoria dell'orologio non basta per tenerne diversi insieme.
// Il sonno iniziato prima di mezzanotte sta nel file del giorno dopo, quindi ieri va sempre ricalcolato.
export function compute(days, last = 0) {
  const now = new Date()
  const today = dayKey(now)
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const ends = readJson('ends') || {}
  let energy = ends[keyBefore(today, days + 1)]
  let started = energy !== undefined
  if (!started) energy = PARAMS.startEnergy
  let out = null
  for (let ago = days; ago >= last; ago--) {
    out = null
    const key = keyBefore(today, ago)
    const s = loadDay(key)
    if (!s) {
      // giorno senza dati: si riparte dal valore neutro
      if (started) energy = PARAMS.startEnergy
      continue
    }
    started = true
    const raw = readJson('r_' + key) || { hr: [], stress: [] }
    const next = (ago > 0 ? sleepOf(readJson('s_' + keyBefore(today, ago - 1))) : [])
      .filter((x) => x[0] < 0)
      .map((x) => [x[0] + 1440, x[1] + 1440, x[2]])
    const n = ago === 0 ? nowMin : 1440
    const profile = loadProfile(s.rest, s.vo2)
    const r = computeDay(
      { n, hr: raw.hr, stress: raw.stress, samples: s.samples, sleep: sleepOf(s).concat(next), workouts: s.workouts },
      profile,
      energy
    )
    energy = r.energy
    if (ago > 0) ends[key] = Math.round(energy * 10) / 10
    if (ago === last) out = { key, n, r, raw, s, profile }
  }
  const min = keyBefore(today, 30)
  for (const k in ends) if (k < min) delete ends[k]
  writeJson('ends', ends, true)
  return out
}

// Oggi soltanto, se il finale di ieri e' gia' noto; altrimenti ricalcola anche i due giorni prima.
// Il finale di ieri cambia quando arriva la notte iniziata prima di mezzanotte o altri dati di ieri.
export function computeToday() {
  const today = dayKey(new Date())
  const yesterday = keyBefore(today, 1)
  const t = readJson('s_' + today)
  const y = loadDay(yesterday)
  const sig = [MODEL, yesterday, y ? y.samples.length : 0, y ? y.sleep.length : 0]
    .concat(((t && t.sleep) || []).filter((x) => x.start < 0).map((x) => x.id))
    .join('|')
  if (readJson('finale') === sig) return compute(0)
  const d = compute(2)
  writeJson('finale', sig, false)
  return d
}

// Giorni da mandare al telefono, dal piu' vecchio. Oggi si manda sempre, ieri quando cambia,
// quelli prima una volta sola in forma definitiva.
export function daysToSend() {
  const today = dayKey(new Date())
  const sent = readSent()
  const out = []
  for (let ago = 7; ago >= 1; ago--) {
    const key = keyBefore(today, ago)
    if (sent.k[key] !== sendMark(key, ago) && hasDay(ago)) out.push(ago)
  }
  return out
}

export function markSent(key, ago) {
  const sent = readSent()
  sent.k[key] = sendMark(key, ago)
  const min = keyBefore(dayKey(new Date()), 10)
  for (const k in sent.k) if (k < min) delete sent.k[k]
  writeJson('inviati', sent, false)
}

function readSent() {
  const v = readJson('inviati')
  return v && v.m === MODEL ? v : { m: MODEL, k: {} }
}

function sendMark(key, ago) {
  if (ago > 1) return 'f'
  return readJson('finale') + '#' + (readJson('ratings') || []).filter((x) => x[0] === key).length
}

export function addRating(value, energy) {
  const now = new Date()
  const list = readJson('ratings') || []
  list.push([dayKey(now), now.getHours() * 60 + now.getMinutes(), value, Math.round(energy)])
  writeJson('ratings', list.slice(-120), true)
}

// Ultimo minuto con un valore, 0 se non ce ne sono.
function lastMinute(a) {
  let i = a.length - 1
  while (i > 0 && !a[i]) i--
  return Math.max(0, i)
}

const hex = (v) => {
  const x = Math.max(0, Math.min(255, Math.round(v))).toString(16)
  return x.length < 2 ? '0' + x : x
}

// Riassunto compatto del giorno per il QR: 24 ore x (battito, stress, passi/100, energia).
export function exportDay(d) {
  const mean = (a, h) => {
    let t = 0
    let c = 0
    for (let i = h * 60; i < h * 60 + 60; i++)
      if (a[i] > 0) {
        t += a[i]
        c++
      }
    return c ? t / c : 0
  }
  let grid = ''
  let prev = 0
  for (let h = 0; h < 24; h++) {
    let st = prev
    for (const s of d.s.samples) if (s[0] <= h * 60 + 60) st = Math.max(st, s[1])
    const e = d.r.curve[Math.min(d.n, h * 60 + 60) - 1]
    grid += hex(mean(d.raw.hr, h)) + hex(mean(d.raw.stress, h)) + hex((st - prev) / 100)
    grid += hex(h * 60 < d.n ? e : 0)
    prev = st
  }
  const p = d.profile
  const rat = (readJson('ratings') || [])
    .filter((x) => x[0] === d.key)
    .map((x) => x[1] + ':' + x[2] + ':' + x[3])
  const sl = d.s.sleep.map((x) => x.start + ':' + x.end)
  const svc = readJson('svc') || {}
  const starts = (svc.starts || []).map((x) => x.join(':'))
  // ultimo segnale del servizio ed eventuale errore, con i soli caratteri ammessi dal QR
  const service = (svc.m || 0) + ':' + ('' + (svc.err || '')).toUpperCase().replace(/[^0-9A-Z:.-]/g, ' ')
  const work = (d.s.workouts || []).map((x) => x.join(':'))
  const stressCount = d.raw.stress.filter((x) => x > 0).length
  // solo caratteri "alfanumerici" del QR: codice piu' piccolo e moduli piu' grandi
  return [
    'ER3',
    d.key,
    [p.age, Math.round(p.weight), Math.round(p.height), Math.round(p.rest), Math.round(p.vo2max)].join('*'),
    [Math.round(d.r.active), Math.round(d.r.total), Math.round(d.r.zepp), d.r.steps].join('*'),
    [d.n, d.s.samples.length, stressCount, d.s.bg || 0, d.s.bgLast || 0, lastMinute(d.raw.hr), lastMinute(d.raw.stress)].join('*'),
    sl.join('*'),
    rat.join('*'),
    starts.join('*'),
    work.join('*'),
    service,
    grid,
  ]
    .join('/')
    .toUpperCase()
}
