import qrcode from '../lib/qrcode'
import { parseDay, readDays, summary } from '../lib/giorni'

// Statistiche nell'app Zepp, sul telefono. La pagina si ridisegna quando cambia settingsStorage.
const INK = '#f1f4f2'
const SOFT = '#a9b3ad'
const CARD = '#1a201d'
const ENERGY = '#199e70'
const HEART = '#3987e5'
const STRESS = '#c98500'
const SHARE_DAYS = 5

const two = (x) => (x < 10 ? '0' + x : '' + x)
const date = (key) => key.slice(6) + '/' + key.slice(4, 6)
const clock = (m) => {
  const t = (m + 1440) % 1440
  return Math.floor(t / 60) + ':' + two(t % 60)
}
const slot = (h) => h + '–' + (h + 1)
const span = (m) => (m ? Math.floor(m / 60) + 'h ' + two(m % 60) : '–')
const show = (v) => (v === null || v === undefined ? '–' : '' + v)

const box = (style, children, onClick) => View(onClick ? { style, onClick } : { style }, children)
const line = (text, style) =>
  View({ style: Object.assign({ color: INK, fontSize: '15px', lineHeight: '22px' }, style) }, [Text({}, [text])])
const row = (children, style) => box(Object.assign({ display: 'flex', flexDirection: 'row' }, style), children)
const card = (children) =>
  box({ background: CARD, borderRadius: '14px', padding: '14px', marginBottom: '12px' }, children)

function button(label, onClick) {
  const style = {
    background: '#2b3430',
    color: INK,
    borderRadius: '20px',
    fontSize: '15px',
    padding: '6px 14px',
    textTransform: 'none',
  }
  return Button({ label, style, onClick })
}

// 24 barre su una scala fissa. Toccando una colonna si sceglie l'ora, uguale per tutti i grafici.
// L'energia e' quella a fine ora, battito e stress sono medie dell'ora.
function chart(title, values, lo, hi, color, hour, pick) {
  const known = values.filter((v) => v !== null)
  const max = known.length ? Math.max(...known) : null
  const at = values.indexOf(max)
  const bars = values.map((v, i) => {
    const h = v === null ? 0 : Math.max(2, Math.round((90 * (Math.min(v, hi) - lo)) / (hi - lo)))
    const column = { flex: '1 1 0', minWidth: 0, height: '110px', display: 'flex', alignItems: 'flex-end' }
    // si tocca tutta la colonna, non solo la barra
    return box(Object.assign(column, { background: i === hour ? '#2b3430' : 'transparent' }), [
      box({
        width: '100%',
        marginRight: i < 23 ? '2px' : 0,
        height: h + 'px',
        background: color,
        opacity: hour < 0 || i === hour ? 1 : 0.5,
        borderRadius: '3px 3px 0 0',
      }),
    ], () => pick(i === hour ? -1 : i))
  })
  const axis = ['0', '6', '12', '18'].map((t) => line(t, { flex: '1 1 0', color: SOFT, fontSize: '12px' }))
  return card([
    row([
      line(title, { flex: '1 1 0', fontWeight: 600 }),
      line(hour < 0 ? 'Tocca una barra' : slot(hour) + ': ' + (values[hour] === null ? 'nessun dato' : values[hour]), {
        color: hour < 0 ? SOFT : INK,
        fontSize: hour < 0 ? '13px' : '17px',
        fontWeight: hour < 0 ? 400 : 600,
      }),
    ]),
    line(max === null ? 'Nessun dato' : 'Massimo ' + max + ', ore ' + slot(at), { color: SOFT, fontSize: '13px', marginBottom: '8px' }),
    row(bars, { borderBottom: '1px solid #3a4540' }),
    row(axis),
  ])
}

const pair = (name, value) =>
  row([line(name, { flex: '1 1 0', color: SOFT }), line(value, {})], { padding: '3px 0' })

const table = (head, rows) =>
  [head].concat(rows).map((cells, i) =>
    row(
      cells.map((c) => line(c, { flex: '1 1 0', fontSize: '13px', color: i ? INK : SOFT })),
      { borderBottom: '1px solid #2b3430', padding: '4px 0' }
    )
  )

function share(days, keys) {
  const last = keys.slice(-SHARE_DAYS)
  const text = last.map((k) => days[k]).join('+')
  const q = qrcode(0, 'L')
  q.addData(text, 'Alphanumeric')
  q.make(3)
  return [
    line('Fai uno screenshot con tutto il codice e mandalo a Claude. Contiene gli ultimi ' + last.length + ' giorni.', {
      color: SOFT,
      margin: '10px 0',
    }),
    box({ background: '#ffffff', padding: '12px', textAlign: 'center' }, [
      Image({ src: q.createDataURL(4, 0), alt: 'Codice con i dati', style: { width: '100%', imageRendering: 'pixelated' } }),
    ]),
  ]
}

AppSettingsPage({
  build({ settingsStorage }) {
    const days = readDays(settingsStorage.getItem('giorni'))
    const keys = Object.keys(days).sort()
    const page = (children) =>
      box({ background: '#101412', color: INK, minHeight: '100vh', padding: '16px', boxSizing: 'border-box' }, children)
    if (!keys.length)
      return page([
        line('Energia Reale', { fontSize: '22px', fontWeight: 600, lineHeight: '32px' }),
        line('Ancora nessun dato. Tieni il telefono vicino, apri l’app sull’orologio e aspetta che in fondo dica “Telefono: aggiornato”.', {
          color: SOFT,
        }),
      ])

    const ui = readDays(settingsStorage.getItem('vista'))
    const set = (change) => settingsStorage.setItem('vista', JSON.stringify(Object.assign({}, ui, change)))
    // senza una scelta resta sull'ultimo giorno, anche quando ne arriva uno nuovo
    const i = keys.indexOf(ui.key) < 0 ? keys.length - 1 : keys.indexOf(ui.key)
    const d = parseDay(days[keys[i]])
    const s = summary(d)
    const go = (k) => set({ key: k === keys.length - 1 ? '' : keys[k] })
    const hour = ui.hour >= 0 && ui.hour < 24 ? ui.hour : -1
    const lastHour = Math.max(0, Math.ceil(d.n / 60) - 1)
    const pick = (h) => set({ hour: h })
    const at = new Date(+settingsStorage.getItem('aggiornato'))

    const recent = keys
      .slice(-14)
      .reverse()
      .map((k) => {
        const x = parseDay(days[k])
        const y = summary(x)
        return [date(k), show(y.best), show(y.last), '' + x.active, '' + x.zepp, span(y.asleep)]
      })
    const hourly = d.hours.map((h, k) => ['' + k, show(h.energy), show(h.hr), show(h.stress), show(h.steps)])

    return page([
      line('Energia Reale', { fontSize: '22px', fontWeight: 600, lineHeight: '32px' }),
      line('Aggiornato il ' + two(at.getDate()) + '/' + two(at.getMonth() + 1) + ' alle ' + at.getHours() + ':' + two(at.getMinutes()), {
        color: SOFT,
        fontSize: '13px',
        marginBottom: '12px',
      }),
      row(
        [
          button('Prima', () => i > 0 && go(i - 1)),
          line(date(keys[i]), { fontSize: '18px', fontWeight: 600 }),
          button('Dopo', () => i < keys.length - 1 && go(i + 1)),
        ],
        { justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }
      ),
      card([
        line('Energia', { color: SOFT }),
        line(show(s.last), { fontSize: '52px', lineHeight: '58px', fontWeight: 600 }),
        line((d.n < 1440 ? 'alle ' + clock(d.n) : 'a fine giornata') + ', massimo del giorno ' + show(s.best), { color: SOFT }),
      ]),
      row(
        [
          button('Ora prima', () => pick(hour < 0 ? lastHour : Math.max(0, hour - 1))),
          line(hour < 0 ? 'Tutte le ore' : 'Ore ' + slot(hour), { fontWeight: 600 }),
          button('Ora dopo', () => pick(hour < 0 ? 0 : Math.min(lastHour, hour + 1))),
        ],
        { justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }
      ),
      chart('Energia', d.hours.map((h) => h.energy), 0, 100, ENERGY, hour, pick),
      chart('Battito medio', d.hours.map((h) => h.hr), 30, 180, HEART, hour, pick),
      chart('Stress medio', d.hours.map((h) => h.stress), 0, 100, STRESS, hour, pick),
      card([
        pair('Calorie attive', d.active + ' kcal'),
        pair('Attive secondo Zepp', d.zepp + ' kcal'),
        pair('Calorie totali', d.total + ' kcal'),
        pair('Passi', '' + d.steps),
        pair('Sonno', d.sleep.map((x) => clock(x[0]) + '–' + clock(x[1])).join(', ') || '–'),
        pair('Voti', d.ratings.map((x) => x[1] + ' alle ' + clock(x[0])).join(', ') || '–'),
        pair('Registrazioni', '' + d.samples),
      ]),
      card(
        [line('Ultimi giorni', { fontWeight: 600 })].concat(
          table(['Giorno', 'Max', 'Fine', 'Attive', 'Zepp', 'Sonno'], recent)
        )
      ),
      card(
        [button(ui.table ? 'Nascondi ora per ora' : 'Vedi ora per ora', () => set({ table: !ui.table }))].concat(
          ui.table ? table(['Ora', 'Energia', 'Battito', 'Stress', 'Passi'], hourly) : []
        )
      ),
      card(
        [button(ui.share ? 'Nascondi codice' : 'Condividi con Claude', () => set({ share: !ui.share }))].concat(
          ui.share ? share(days, keys) : []
        )
      ),
    ])
  },
})
