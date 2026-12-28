import { readFileSync, writeFileSync, readdirSync, rmSync } from '@zos/fs'

export function dayKey(d) {
  const p = (x) => (x < 10 ? '0' + x : '' + x)
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate())
}

export function keyBefore(key, days) {
  return dayKey(new Date(+key.slice(0, 4), +key.slice(4, 6) - 1, +key.slice(6, 8) - days, 12))
}

export function readJson(path) {
  for (const p of [path, path + '.b']) {
    try {
      const t = readFileSync({ path: p, options: { encoding: 'utf8' } })
      if (t) return JSON.parse(t)
    } catch (e) {
      // file assente o scrittura interrotta: prova la copia
    }
  }
  return null
}

// La copia si scrive per prima: se il sistema interrompe il servizio, una delle due resta integra.
export function writeJson(path, obj, backup) {
  const o = { data: JSON.stringify(obj), options: { encoding: 'utf8' } }
  if (backup) writeFileSync({ path: path + '.b', data: o.data, options: o.options })
  writeFileSync({ path, data: o.data, options: o.options })
}

// File giornalieri: r_AAAAMMGG (battito, stress), s_AAAAMMGG (sonno, riposo), p_ e q_ (campioni).
export function prune(oldestKey) {
  try {
    for (const f of readdirSync({ path: '' }) || []) {
      const m = /^[pqrs]_(\d{8})/.exec(f)
      if (m && m[1] < oldestKey) rmSync({ path: f })
    }
  } catch (e) {
    console.log('prune: ' + e)
  }
}
