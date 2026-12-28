// Motore di calcolo: funzioni pure, nessuna dipendenza dall'orologio.
// Tutti i tempi sono minuti dalla mezzanotte locale.

export const PARAMS = {
  // camminata / corsa (kcal nette per kg per km)
  walkCost: 0.55,
  runCost: 0.95,
  runCadence: 140, // passi/min oltre i quali si considera corsa
  stepFactor: 0.396, // lunghezza passo / altezza
  runStepFactor: 0.55,
  walkHrBlend: 0.15, // quanto il battito puo' alzare la stima da passi
  walkHrCap: 1.3, // ... e fino a che punto
  // sforzo senza passi (bici, palestra)
  hrOnlyMin: 0.5, // fuori dagli allenamenti: da seduti il battito puo' superare 100 senza sforzo
  hrWorkoutMin: 0.3, // durante un allenamento registrato
  hrOnlyScale: 0.75,
  // energia, punti al minuto
  baseDrain: 0.03,
  loadDrain: 0.042,
  effortDrain: 0.7,
  effortExp: 2.2,
  effortMin: 0.3, // camminando o in allenamento
  effortMinStill: 0.45, // da fermi
  restCharge: 0.03,
  sleepDeep: 0.2,
  sleepRem: 0.15,
  sleepLight: 0.14,
  startEnergy: 50,
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)

export const AWAKE = 0
export const LIGHT = 1
export const REM = 2
export const DEEP = 3

export function bmrPerMin(p) {
  const s = p.male === false ? -161 : 5
  return (10 * p.weight + 6.25 * p.height - 5 * p.age + s) / 1440
}

// Porta in avanti l'ultimo valore valido per al massimo `gap` minuti; 0 = assente.
export function fill(arr, n, lo, hi, gap) {
  const out = new Array(n)
  let last = 0
  let at = -9999
  for (let i = 0; i < n; i++) {
    const v = (arr && arr[i]) || 0
    if (v >= lo && v <= hi) {
      last = v
      at = i
    }
    out[i] = i - at <= gap ? last : 0
  }
  return out
}

// samples: [[minuto, passiCumulati, kcalZepp, dorme], ...]
// Ripartisce i passi di ogni intervallo dando piu' peso ai minuti con battito alto.
export function spreadSteps(samples, hr, rest, n) {
  const out = new Array(n).fill(0)
  let m0 = 0
  let s0 = 0
  for (const s of samples || []) {
    const m1 = Math.min(s[0], n)
    let left = s[1] - s0
    if (m1 <= m0) {
      if (left > 0 && m0 > 0) out[m0 - 1] += left
      s0 = Math.max(s0, s[1])
      continue
    }
    if (left > 0) {
      const w = []
      let tot = 0
      for (let i = m0; i < m1; i++) {
        const x = 1 + Math.max(0, (hr[i] || rest) - rest - 10)
        w.push(x)
        tot += x
      }
      const all = left
      for (let i = m0; i < m1; i++) {
        const v = Math.min(180, (all * w[i - m0]) / tot)
        out[i] = v
        left -= v
      }
      if (left > 0) for (let i = m0; i < m1; i++) out[i] += left / (m1 - m0)
    }
    m0 = m1
    s0 = Math.max(s0, s[1])
  }
  return out
}

export function netKcal(p, steps, hrr, P, workout) {
  const hrNet = hrr > 0 ? ((p.weight * 3.5 * 5) / 1000) * hrr * (p.vo2max / 3.5 - 1) : 0
  if (steps >= P.runCadence) {
    const run = (P.runCost * p.weight * steps * P.runStepFactor * p.height) / 1e5
    return clamp(run + 0.3 * (hrNet - run), run * 0.85, run * 1.25)
  }
  const walk = (P.walkCost * p.weight * steps * P.stepFactor * p.height) / 1e5
  if (steps >= 30) return clamp(walk + P.walkHrBlend * (hrNet - walk), walk, walk * P.walkHrCap)
  // pochi passi: conta solo uno sforzo cardiaco chiaro, non l'agitazione
  return Math.max(walk, hrr >= (workout ? P.hrWorkoutMin : P.hrOnlyMin) ? hrNet * P.hrOnlyScale : 0)
}

// day: { n, hr[], stress[], samples[], sleep[[start, stop, fase]], workouts[[start, stop]] }
export function computeDay(day, profile, startEnergy, P = PARAMS) {
  const p = profile
  const n = clamp(day.n, 0, 1440)
  const hr = fill(day.hr, n, 30, 230, 10)
  const st = fill(day.stress, n, 1, 100, 15)
  const steps = spreadSteps(day.samples, hr, p.rest, n)
  const range = Math.max(40, p.max - p.rest)
  const phase = new Array(n).fill(AWAKE)
  // "sta dormendo" segnalato dall'orologio prima che arrivino le fasi
  for (const s of day.samples || [])
    if (s[3]) for (let i = Math.max(0, s[0] - 10); i < Math.min(n, s[0]); i++) phase[i] = LIGHT
  for (const s of day.sleep || [])
    for (let i = Math.max(0, s[0]); i < Math.min(n, s[1]); i++) phase[i] = s[2]

  const training = new Array(n).fill(false)
  for (const w of day.workouts || []) for (let i = Math.max(0, w[0]); i < Math.min(n, w[1]); i++) training[i] = true

  const bmr = bmrPerMin(p)
  const curve = new Array(n)
  let e = startEnergy
  let active = 0
  let covered = 0
  let charged = 0
  let drained = 0
  for (let i = 0; i < n; i++) {
    const has = hr[i] > 0
    if (has) covered++
    const hrr = has ? clamp((hr[i] - p.rest) / range, 0, 1) : 0
    let d
    if (phase[i] !== AWAKE) {
      const rate = phase[i] === DEEP ? P.sleepDeep : phase[i] === REM ? P.sleepRem : P.sleepLight
      // sonno con stress o battito alti: ricarica fino a 4 volte minore
      const qs = st[i] ? 1 - clamp((st[i] - 20) / 50, 0, 1) : 1
      const qh = has ? 1 - clamp((hrr - 0.05) / 0.2, 0, 1) : 0.7
      d = rate * Math.max(0.25, Math.min(qs, qh)) * (1 - Math.pow(e / 100, 4))
    } else {
      active += netKcal(p, steps[i], hrr, P, training[i])
      const calm = steps[i] < 5 && has && hrr < 0.1 && st[i] > 0 && st[i] <= 25
      if (calm) d = P.restCharge
      else {
        const hn = clamp(hrr / 0.3, 0, 1)
        const sn = st[i] ? clamp((st[i] - 20) / 60, 0, 1) : hn
        d = -P.baseDrain - P.loadDrain * (0.6 * sn + 0.4 * hn)
        if (hrr > (steps[i] >= 30 || training[i] ? P.effortMin : P.effortMinStill)) d -= P.effortDrain * Math.pow(hrr, P.effortExp)
      }
    }
    const before = e
    e = clamp(e + d, 0, 100)
    if (e > before) charged += e - before
    else drained += before - e
    curve[i] = e
  }
  const last = day.samples && day.samples.length ? day.samples[day.samples.length - 1] : [0, 0, 0]
  return {
    energy: e,
    curve,
    active,
    total: active + bmr * n,
    zepp: last[2] || 0,
    steps: last[1] || 0,
    charged,
    drained,
    coverage: n ? covered / n : 0,
  }
}
