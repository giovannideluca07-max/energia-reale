import { HeartRate, Stress, Sleep, Step, Calorie, Workout } from '@zos/sensor'
import { dayKey, keyBefore, readJson, writeJson } from './store'
import { normalizeSleep, mergeSessions, stressToMinutes } from './normalize'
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

// Scrive i campioni in attesa. Lancia un errore se il sistema non permette di scrivere.
export function flush(list) {
  const keys = list.map((x) => x.key).filter((k, i, a) => a.indexOf(k) === i)
  for (const key of keys) {
    const s = loadSmall(key)
    for (const x of list) {
      if (x.key !== key) continue
      const last = s.samples[s.samples.length - 1]
      if (last && last[0] > x.row[0]) continue
      if (last && x.row[0] - last[0] < 2) s.samples.pop()
      s.samples.push(x.row)
      if (x.bg) {
        s.bg = (s.bg || 0) + 1
        s.bgLast = x.row[0]
      }
    }
    writeJson('s_' + key, s, true)
    // la scrittura puo' fallire senza errori: rilegge e, se manca, lascia i campioni in attesa
    const back = readJson('s_' + key)
    if (!back || back.samples.length !== s.samples.length) throw new Error('scrittura non riuscita')
  }
}

function loadSmall(key) {
  return readJson('s_' + key) || { samples: [], sleep: [], naps: [], rest: 0, vo2: 0 }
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
  s.rest = attempt(() => new HeartRate().getResting(), 0) || s.rest
  s.vo2 = attempt(() => new Workout().getStatus().vo2Max, 0) || s.vo2
  writeJson('s_' + key, s, true)
}

// Usata all'apertura dell'app.
export function record() {
  const x = sample(false)
  if (x) flush([x])
  recordDay()
}
