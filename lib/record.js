import { HeartRate, Stress, Sleep, Step, Calorie, Workout } from '@zos/sensor'
import { dayKey, keyBefore, readJson, writeJson } from './store'
import { normalizeSleep, mergeSamples, mergeSessions, stressToMinutes, workoutsToday } from './normalize'
import { AWAKE, LIGHT, REM, DEEP } from './engine'

const attempt = (f, d) => {
  try {
    const v = f()
    return v === undefined || v === null ? d : v
  } catch (e) {
    console.log('sensore: ' + e)
    return d
  }
}

function readSleep(nowMin) {
  const sl = new Sleep()
  const c = sl.getStageConstantObj()
  const map = {}
  map[c.WAKE_STAGE] = AWAKE
  map[c.REM_STAGE] = REM
  map[c.LIGHT_STAGE] = LIGHT
  map[c.DEEP_STAGE] = DEEP
  const stages = (sl.getStage() || []).map((s) => ({
    start: s.start,
    stop: s.stop,
    phase: map[s.model] === undefined ? LIGHT : map[s.model],
  }))
  return normalizeSleep(sl.getInfo(), stages, nowMin)
}

// Campione leggero: passi, calorie Zepp, stato di sonno.
export function sample(bg) {
  const now = new Date()
  const m = now.getHours() * 60 + now.getMinutes()
  const steps = attempt(() => new Step().getCurrent(), 0)
  // subito dopo mezzanotte il contatore potrebbe non essere ancora azzerato
  if (m < 15 && steps > 180 * (m + 1)) return null
  return {
    key: dayKey(now),
    bg,
    row: [m, steps, attempt(() => new Calorie().getCurrent(), 0), attempt(() => new Sleep().getSleepingStatus(), 0)],
  }
}

// I campioni stanno in file separati di 3 ore: un file perso o rovinato non trascina la giornata.
// p_ scritti solo dal servizio, q_ solo dall'app: nessuno riscrive i dati dell'altro.
const BLOCK = 180

export function blockPath(x) {
  return 'p_' + x.key + '_' + Math.floor(x.row[0] / BLOCK)
}

// Scrive un blocco e controlla che sia davvero su disco.
export function writeBlock(path, rows) {
  writeJson(path, rows, true)
  const back = readJson(path)
  if (!back || back.length !== rows.length) throw new Error('scrittura non riuscita')
}

export function readBlock(path) {
  return readJson(path) || []
}

export function loadDay(key) {
  const s = readJson('s_' + key)
  const bg = []
  for (let b = 0; b < 1440 / BLOCK; b++) bg.push(readBlock('p_' + key + '_' + b))
  const own = readBlock('q_' + key)
  const rows = mergeSamples(bg)
  if (!s && !rows.length && !own.length) return null
  const out = s || emptyDay()
  // s.samples: giorni registrati fino alla versione 1.1.7
  out.samples = mergeSamples([out.samples, own, rows])
  out.bg = rows.length || out.bg || 0
  if (rows.length) out.bgLast = rows[rows.length - 1][0]
  return out
}

function emptyDay() {
  return { samples: [], sleep: [], naps: [], rest: 0, vo2: 0 }
}

function loadSmall(key) {
  return readJson('s_' + key) || emptyDay()
}

// Letture pesanti: battito, stress e sonno di tutta la giornata.
export function recordDay() {
  const now = new Date()
  const key = dayKey(now)
  const m = now.getHours() * 60 + now.getMinutes()
  const hr = attempt(() => new HeartRate().getToday(), [])
  const stress = attempt(() => stressToMinutes(new Stress().getToday()), [])
  if (hr.length || stress.length) writeJson('r_' + key, { hr, stress }, false)

  const s = loadSmall(key)
  const session = attempt(() => readSleep(m), null)
  if (session) {
    const y = readJson('s_' + keyBefore(key, 1))
    // il sensore puo' restituire ancora la notte precedente
    const old = y && y.sleep.some((o) => o.id === session.id)
    if (!old) s.sleep = mergeSessions(s.sleep, session)
  }
  s.naps = attempt(() => new Sleep().getNap(), [])
    .filter((x) => x.stop > x.start && x.stop <= m + 5)
    .map((x) => [x.start, x.stop, LIGHT])
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 1000
  const w = attempt(() => workoutsToday(new Workout().getHistory(), midnight, m), [])
  if (w.length) s.workouts = w
  s.rest = attempt(() => new HeartRate().getResting(), 0) || s.rest
  s.vo2 = attempt(() => new Workout().getStatus().vo2Max, 0) || s.vo2
  writeJson('s_' + key, s, true)
}

// Usata all'apertura dell'app.
export function record() {
  const x = sample(false)
  if (x) {
    const path = 'q_' + x.key
    writeJson(path, mergeSamples([readBlock(path), [x.row]]), true)
  }
  recordDay()
}
