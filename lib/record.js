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

// Legge i sensori e aggiorna i file di oggi.
// In background le scritture falliscono a schermo acceso: battito e stress si recuperano
// alla lettura successiva, i passi vengono ripartiti su un intervallo piu' lungo.
export function record() {
  const now = new Date()
  const key = dayKey(now)
  const m = now.getHours() * 60 + now.getMinutes()

  const hr = attempt(() => new HeartRate().getToday(), [])
  const stress = attempt(() => stressToMinutes(new Stress().getToday()), [])
  if (hr.length || stress.length) writeJson('r_' + key, { hr, stress }, false)

  const s = readJson('s_' + key) || { samples: [], sleep: [], naps: [], rest: 0, vo2: 0 }
  const steps = attempt(() => new Step().getCurrent(), 0)
  const kcal = attempt(() => new Calorie().getCurrent(), 0)
  const asleep = attempt(() => new Sleep().getSleepingStatus(), 0)
  const last = s.samples[s.samples.length - 1]
  // subito dopo mezzanotte il contatore potrebbe non essere ancora azzerato
  const stale = m < 15 && steps > 180 * (m + 1)
  if (!stale) {
    if (last && m - last[0] < 2) s.samples.pop()
    s.samples.push([m, steps, kcal, asleep])
  }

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
