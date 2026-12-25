// Prepara la cartella site/ con il pacchetto per l'orologio e la pagina di installazione.
// Uso: node scripts/site.mjs <host/percorso pubblico, senza https://>
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import qrcode from '../lib/qrcode.js'

const base = process.argv[2].replace(/^https?:\/\//, '').replace(/\/$/, '')
const version = JSON.parse(readFileSync('app.json', 'utf8')).app.version
const zabs = readdirSync('dist').filter((f) => f.endsWith('.zab'))
if (zabs.length !== 1) throw new Error('attesa una sola .zab, trovate ' + zabs.length)
const zab = 'dist/' + zabs[0]
const zpks = JSON.parse(execFileSync('unzip', ['-p', zab, 'manifest.json'], { encoding: 'utf8' })).zpks
if (zpks.length !== 1) throw new Error('atteso un solo .zpk, trovati ' + zpks.length)

rmSync('site', { recursive: true, force: true })
mkdirSync('site')
const file = `energia-reale-${version.name}.zip`
writeFileSync('site/' + file, execFileSync('unzip', ['-p', zab, zpks[0].name], { maxBuffer: 1 << 26 }))
const url = `zpkd1://${base}/${file}`
const q = qrcode(0, 'M')
q.addData(url)
q.make()
writeFileSync(
  'site/index.html',
  `<!DOCTYPE html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Energia Reale</title><style>
body{font:17px/1.5 system-ui,sans-serif;max-width:26rem;margin:0 auto;padding:2rem 1.25rem;background:#101412;color:#f1f4f2}
h1{font-size:1.6rem;margin:0}p{color:#b4bdb8}a.b{display:block;text-align:center;padding:1rem;border-radius:999px;background:#4cc38a;color:#06140d;font-weight:600;text-decoration:none;margin:1.5rem 0}
svg{display:block;width:100%;max-width:18rem;height:auto;margin:1rem auto;background:#fff;border-radius:12px}h2{font-size:1.1rem;margin-top:2rem}
</style></head><body><h1>Energia Reale</h1><p>Versione ${version.name} per Amazfit T-Rex 3 Pro 44 mm</p>
<a class="b" href="${url}">Installa sull'orologio</a>
<h2>Se il pulsante non apre Zepp</h2>
<p>Apri questa pagina su un altro schermo. In Zepp vai in Modalità sviluppatore, tocca Scansiona e inquadra il codice.</p>
${q.createSvgTag({ cellSize: 6, margin: 24, scalable: true })}</body></html>
`
)
console.log(url)
