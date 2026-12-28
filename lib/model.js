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
const MODEL = 2

export function hasDay(ago) {
  return !!readJson('s_' + keyBefore(dayKey(new Date()), ago))
}

// Ricalcola da `days` a `last` giorni fa (0 = oggi). Il sonno iniziato prima di mezzanotte
// sta nel file del giorno dopo, quindi ieri va sempre ricalcolato.
export function compute(days, last = 0) {
  const now = new Date()
  const today = dayKey(now)
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const ends = readJson('ends') || {}
  const keys = []
  for (let i = days; i >= last; i--) keys.push(keyBefore(today, i))
  const small = keys.map(loadDay)
  if (last > 0) small.push(loadDay(keyBefore(today, last - 1)))
  let energy = ends[keyBefore(keys[0], 1)]
  let started = energy !== undefined
  if (!started) energy = PARAMS.startEnergy
  const out = []
  for (let i = 0; i < keys.length; i++) {
    const s = small[i]
    if (!s) {
      // giorno senza dati: si riparte dal valore neutro
      if (started) energy = PARAMS.startEnergy
      continue
    }
    started = true
    const raw = readJson('r_' + keys[i]) || { hr: [], stress: [] }
    const next = sleepOf(small[i + 1])
      .filter((x) => x[0] < 0)
      .map((x) => [x[0] + 1440, x[1] + 1440, x[2]])
    const n = keys[i] === today ? nowMin : 1440
    const profile = loadProfile(s.rest, s.vo2)
    const r = computeDay(
      { n, hr: raw.hr, stress: raw.stress, samples: s.samples, sleep: sleepOf(s).concat(next), workouts: s.workouts },
      profile,
      energy
    )
    energy = r.energy
    if (keys[i] !== today) ends[keys[i]] = Math.round(energy * 10) / 10
    out.push({ key: keys[i], n, r, raw, s, profile })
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
  if (readJson('finale') === sig) return compute(0)[0]
  const days = compute(2)
  writeJson('finale', sig, false)
  const d = days[days.length - 1]
  return d && d.key === today ? d : null
}

export function addRating(value, energy) {
  const now = new Date()
  const list = readJson('ratings') || []
  list.push([dayKey(now), now.getHours() * 60 + now.getMinutes(), value, Math.round(energy)])
  writeJson('ratings', list.slice(-120), true)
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
  const starts = ((readJson('svc') || {}).starts || []).map((x) => x.join(':'))
  const work = (d.s.workouts || []).map((x) => x.join(':'))
  const stressCount = d.raw.stress.filter((x) => x > 0).length
  // solo caratteri "alfanumerici" del QR: codice piu' piccolo e moduli piu' grandi
  return [
    'ER3',
    d.key,
    [p.age, Math.round(p.weight), Math.round(p.height), Math.round(p.rest), Math.round(p.vo2max)].join('*'),
    [Math.round(d.r.active), Math.round(d.r.total), Math.round(d.r.zepp), d.r.steps].join('*'),
    [d.n, d.s.samples.length, stressCount, d.s.bg || 0].join('*'),
    sl.join('*'),
    rat.join('*'),
    starts.join('*'),
    work.join('*'),
    grid,
  ]
    .join('/')
    .toUpperCase()
}
