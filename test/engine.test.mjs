import test from 'node:test'
import assert from 'node:assert/strict'
import { computeDay, bmrPerMin, spreadSteps, DEEP, LIGHT, REM } from '../lib/engine.js'
import { normalizeSleep, mergeSessions, stressToMinutes, heightCm, workoutsToday, mergeSamples } from '../lib/normalize.js'
import { addDay, parseDay, summary } from '../lib/giorni.js'

export const P = { weight: 73, height: 180, age: 35, male: true, rest: 58, max: 183, vo2max: 42 }
const walkDay = (hr) => ({ n: 14, hr: Array(14).fill(hr), stress: [], samples: [[14, 1432, 101, 0]], sleep: [] })

// Giornata sintetica: sonno fino alle 7, lavoro, attivita' opzionale alle 18
export function synth({ st = 35, hr = 74, sleepSt = 15, sleepHr = 56, workout = 0 } = {}) {
  const H = [], S = [], samples = []
  let steps = 0
  for (let i = 0; i < 1440; i++) {
    const asleep = i < 420 || i >= 1410
    let h = asleep ? sleepHr : hr
    if (workout && i >= 1080 && i < 1080 + workout) h = 150
    H.push(h); S.push(asleep ? sleepSt : st)
    if (!asleep) steps += 7
    if (i % 5 === 4) samples.push([i + 1, steps, 0, 0])
  }
  const sleep = [[-30, 60, LIGHT], [60, 150, DEEP], [150, 330, LIGHT], [330, 420, REM], [1410, 1440, LIGHT]]
  return { n: 1440, hr: H, stress: S, samples, sleep }
}
const settle = (d) => { let e = 50, r; for (let i = 0; i < 6; i++) { r = computeDay(d, P, e); e = r.energy } return r }

test('camminata in piano di circa 1 km', () => {
  const r = computeDay(walkDay(121), P, 50)
  assert.ok(r.active > 37 && r.active < 54, 'attive ' + r.active)
  assert.ok(r.total > 54 && r.total < 71, 'totali ' + r.total)
})
test('battito piu alto = piu calorie, ma con tetto', () => {
  const a = computeDay(walkDay(85), P, 50).active, b = computeDay(walkDay(170), P, 50).active
  assert.ok(b > a && b <= a * 1.31)
})
test('riposo: totali = metabolismo basale', () => {
  const r = computeDay({ n: 60, hr: Array(60).fill(60), stress: Array(60).fill(15), samples: [], sleep: [] }, P, 50)
  assert.equal(r.active, 0); assert.ok(Math.abs(r.total - 60 * bmrPerMin(P)) < 1e-6)
})
test('stress, battito, sforzo e sonno agitato abbassano energia', () => {
  const base = settle(synth())
  assert.ok(settle(synth({ st: 65 })).energy < base.energy)
  assert.ok(settle(synth({ hr: 90 })).energy < base.energy)
  assert.ok(settle(synth({ workout: 45 })).energy < base.energy - 5)
  assert.ok(settle(synth({ sleepSt: 45 })).curve[420] < base.curve[420] - 10)
})
test('giornata normale: escursione ampia, nessuna saturazione', () => {
  const r = settle(synth())
  assert.ok(r.curve[420] > 70 && r.curve[420] < 97, 'mattino ' + r.curve[420])
  assert.ok(r.curve[1409] > 5 && r.curve[1409] < 60, 'sera ' + r.curve[1409])
})
test('dati mancanti: niente ricarica, niente NaN', () => {
  const r = computeDay({ n: 600, hr: [], stress: [], samples: [], sleep: [] }, P, 50)
  assert.ok(r.energy < 50 && r.energy >= 0); assert.equal(r.coverage, 0)
})
test('i passi si conservano anche con campioni radi', () => {
  const s = spreadSteps([[5, 100], [200, 9000], [200, 9050]], Array(200).fill(100), 58, 200)
  assert.ok(Math.abs(s.reduce((a, b) => a + b, 0) - 9050) < 0.01)
})
test('sonno: entrambe le convenzioni oltre mezzanotte', () => {
  for (const [s, e, a, b] of [[1410, 420, 1410, 1430], [-30, 420, -30, -10], [1410, 1860, 1410, 1430]]) {
    const r = normalizeSleep({ startTime: s, endTime: e, totalTime: 440 }, [{ start: a, stop: b, phase: 3 }], 500)
    assert.deepEqual([r.start, r.end, r.segs[0]], [-30, 420, [-30, -10, 3]])
  }
})
test('sonno di ieri letto dopo mezzanotte: scartato', () => {
  assert.equal(normalizeSleep({ startTime: 1410, endTime: 420, totalTime: 440 }, [], 5), null)
})
test('due sessioni di sonno nello stesso giorno restano entrambe', () => {
  const a = { start: -30, end: 420 }, b = { start: 1320, end: 1430 }
  assert.equal(mergeSessions([a], b).length, 2); assert.equal(mergeSessions([a], { start: -30, end: 450 }).length, 1)
})
test('stress in entrambi i formati', () => {
  assert.deepEqual(stressToMinutes([0, 30]), [0, 30])
  const d = new Date(2026, 0, 1, 0, 2)
  assert.deepEqual(stressToMinutes([{ second: d / 1000, stress: 40 }]), [0, 0, 40])
})
test('notti con gli stessi orari ma fasi diverse hanno identita diversa', () => {
  const f = (stop) => normalizeSleep({ startTime: -30, endTime: 420, totalTime: 440, score: 80 }, [{ start: 0, stop, phase: 3 }], 500).id
  assert.notEqual(f(60), f(70)); assert.equal(f(60), f(60))
})
test('altezza in metri o centimetri', () => {
  assert.equal(heightCm(1.8), 180); assert.equal(heightCm(180), 180); assert.equal(heightCm(0), 0)
})
test('stress: scarto veloce uguale al calcolo per data', () => {
  const t0 = new Date(2026, 5, 10) / 1000
  const r = stressToMinutes([5, 700, 1439].map((m) => ({ second: t0 + m * 60 + 20, stress: 10 + (m % 7) })))
  assert.deepEqual([r[5], r[700], r[1439], r.length], [15, 10, 14, 1440])
})
test('battito alto da seduti: niente calorie attive, ma in allenamento si', () => {
  const d = { n: 60, hr: Array(60).fill(108), stress: Array(60).fill(80), samples: [], sleep: [] }
  assert.equal(computeDay(d, P, 80).active, 0)
  assert.ok(computeDay({ ...d, workouts: [[0, 60]] }, P, 80).active > 100)
})
test('allenamenti di oggi, secondi o millisecondi', () => {
  assert.deepEqual(workoutsToday([{ startTime: 3600, duration: 600 }, { startTime: -50, duration: 60 }], 0, 200), [[60, 70]])
  assert.deepEqual(workoutsToday([{ startTime: 1.8e12 + 6e5, duration: 60 }], 1.8e9, 200), [[10, 11]])
})
test('campioni da piu file: ordinati e senza doppioni', () => {
  assert.deepEqual(mergeSamples([[[5, 1], [10, 2]], [[7, 1], [10, 3]]]), [[5, 1], [7, 1], [10, 3]])
})
test('giornata tesa da seduti: sera bassa ma non a zero per ore', () => {
  const r = settle(synth({ st: 70, hr: 90, sleepSt: 18, sleepHr: 61 }))
  assert.ok(r.curve[1409] > 5 && r.curve[1409] < 35, 'sera ' + r.curve[1409])
})
test('telefono: legge il giorno esportato e scarta quelli rovinati', () => {
  const grid = Array.from({ length: 24 }, (_, h) => (h < 2 ? '5A3C0B20' : '00000000')).join('')
  const text = 'ER3/20261228/19*72*185*57*42/54*1840*142*1906/100*20*208*20/-30:415/92:1:20*602:4:70/28:0//' + grid
  const d = parseDay(text)
  assert.deepEqual(d.hours[0], { hr: 90, stress: 60, steps: 1100, energy: 32 })
  assert.equal(d.hours[5].energy, null)
  assert.deepEqual([d.active, d.zepp, d.samples, d.ratings.length, summary(d).asleep], [54, 142, 20, 2, 445])
  assert.equal(parseDay(text.slice(0, -1)), null)
  assert.throws(() => addDay('{}', '20261228', 'x'))
  let all = 'rotto'
  for (let i = 0; i < 95; i++) all = addDay(all, '' + (20260000 + i + 100), text)
  assert.equal(Object.keys(JSON.parse(all)).length, 90)
})
