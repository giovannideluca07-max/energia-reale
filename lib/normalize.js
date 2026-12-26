// Conversione dei dati dei sensori in formati uniformi (funzioni pure).

// La doc dichiara number[], ma descrive anche elementi {second, stress}: gestisce entrambi.
export function stressToMinutes(raw) {
  if (!raw || !raw.length) return []
  if (typeof raw[0] === 'number') return raw
  const minuteOf = (x) => {
    const d = new Date(x.second * 1000)
    return d.getHours() * 60 + d.getMinutes()
  }
  // Creare una data per elemento e' lento: basta lo scarto del primo, salvo nei giorni di cambio dell'ora.
  const valid = raw.filter((x) => x && x.stress)
  if (!valid.length) return []
  const z = valid[valid.length - 1]
  const shift = minuteOf(valid[0]) - Math.floor(valid[0].second / 60)
  const uniform = minuteOf(z) - Math.floor(z.second / 60) === shift
  const out = []
  for (const x of valid) {
    const m = uniform ? Math.floor(x.second / 60) + shift : minuteOf(x)
    while (out.length <= m) out.push(0)
    out[m] = x.stress
  }
  return out
}

// Riporta il sonno a minuti rispetto alla mezzanotte di oggi (negativi = ieri sera).
// Ritorna null se la sessione non e' plausibile (es. dati di ieri letti dopo mezzanotte).
export function normalizeSleep(info, stages, nowMin) {
  if (!info || !info.totalTime) return null
  let end = info.endTime
  let start = info.startTime
  if (end > 1440) {
    end -= 1440
    start -= 1440
  }
  if (start > end) start -= 1440
  if (end > nowMin + 5 || end <= start) return null
  const segs = []
  for (const s of stages || []) {
    let a = s.start
    let b = s.stop
    if (b > 1440 || a >= end) {
      a -= 1440
      b -= 1440
    }
    if (a > b) a -= 1440
    if (b > a && a >= start - 5 && b <= end + 5) segs.push([a, b, s.phase])
  }
  if (!segs.length) segs.push([start, end, 1])
  // l'impronta distingue due notti con gli stessi orari dalla stessa notte letta due volte
  let sum = 0
  for (const x of segs) sum = (sum * 31 + x[0] * 7 + x[1] * 3 + x[2]) % 1000003
  return { id: [start, end, info.score, sum].join('_'), start, end, segs }
}

// Aggiunge o aggiorna una sessione senza perdere quelle non sovrapposte.
export function mergeSessions(list, s) {
  const keep = (list || []).filter((o) => o.end <= s.start || o.start >= s.end)
  keep.push(s)
  keep.sort((a, b) => a.start - b.start)
  return keep
}

// Il T-Rex 3 Pro restituisce l'altezza in metri (1.8), altri modelli in centimetri.
export function heightCm(h) {
  return h > 0 && h < 3 ? h * 100 : h || 0
}
