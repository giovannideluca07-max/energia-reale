// Prepara la cartella site/ con il pacchetto per l'orologio e la pagina di installazione.
// Uso: node scripts/site.mjs <host/percorso pubblico, senza https://>
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import qrcode from '../lib/qrcode.js'

const base = process.argv[2].replace(/^https?:\/\//, '').replace(/\/$/, '')
const version = JSON.parse(readFileSync('app.json', 'utf8')).app.version
const zabs = readdirSync('dist').filter((f) => f.endsWith('.zab'))
if (zabs.length !== 1) throw new Error('attesa una sola .zab, trovate ' + zabs.length)
const zab = 'dist/' + zabs[0]
const zpks = JSON.parse(execFileSync('unzip', ['-p', zab, 'manifest.json'], { encoding: 'utf8' })).zpks
if (zpks.length !== 1) throw new Error('atteso un solo .zpk, trovati ' + zpks.length)

// Zepp installa da link solo pacchetti in modalita' "preview"; la scadenza predefinita e' di 2 giorni.
function previewPackage(zpk, out) {
  const tmp = mkdtempSync(join(tmpdir(), 'er-'))
  const outer = join(tmp, 'app.zip')
  writeFileSync(outer, zpk)
  for (const part of ['device.zip', 'app-side.zip']) {
    execFileSync('unzip', ['-q', outer, part, '-d', tmp])
    const conf = JSON.parse(execFileSync('unzip', ['-p', join(tmp, part), 'app.json'], { encoding: 'utf8' }))
    conf.packageInfo = { ...conf.packageInfo, mode: 'preview', expiredTime: 2147483647 }
    writeFileSync(join(tmp, 'app.json'), JSON.stringify(conf))
    execFileSync('zip', ['-qX', part, 'app.json'], { cwd: tmp })
  }
  execFileSync('zip', ['-qX', 'app.zip', 'device.zip', 'app-side.zip'], { cwd: tmp })
  writeFileSync(resolve(out), readFileSync(outer))
  rmSync(tmp, { recursive: true, force: true })
}

function qrPng(q, cell, margin) {
  const n = q.getModuleCount()
  const size = (n + margin * 2) * cell
  const raw = Buffer.alloc((size + 1) * size, 255)
  for (let y = 0; y < size; y++) {
    raw[y * (size + 1)] = 0
    for (let x = 0; x < size; x++) {
      const r = Math.floor(y / cell) - margin
      const c = Math.floor(x / cell) - margin
      if (r >= 0 && c >= 0 && r < n && c < n && q.isDark(r, c)) raw[y * (size + 1) + 1 + x] = 0
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data])
    const len = Buffer.alloc(4)
    const crc = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    crc.writeUInt32BE(crc32(body))
    return Buffer.concat([len, body, crc])
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(size, 0)
  head.writeUInt32BE(size, 4)
  head[8] = 8 // 8 bit, scala di grigi
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

rmSync('site', { recursive: true, force: true })
mkdirSync('site')
// Indirizzo fisso: il codice salvato sul telefono vale per tutte le versioni.
const file = 'energia-reale.zpk'
previewPackage(execFileSync('unzip', ['-p', zab, zpks[0].name], { maxBuffer: 1 << 26 }), 'site/' + file)
// i codici distribuiti prima dell'indirizzo fisso
for (const v of ['1.1.2', '1.1.3']) copyFileSync('site/' + file, `site/energia-reale-${v}.zpk`)
const url = `zpkd1://${base}/${file}`
const q = qrcode(0, 'M')
q.addData(url)
q.make()
const png = 'energia-reale.png'
writeFileSync('site/' + png, qrPng(q, 16, 4))
writeFileSync(
  'site/index.html',
  `<!DOCTYPE html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Energia Reale</title><style>
body{font:17px/1.5 system-ui,sans-serif;max-width:26rem;margin:0 auto;padding:2rem 1.25rem;background:#101412;color:#f1f4f2}
h1{font-size:1.6rem;margin:0}p{color:#b4bdb8;margin:.25rem 0 0}a.b{display:block;text-align:center;padding:1rem;border-radius:999px;background:#4cc38a;color:#06140d;font-weight:600;text-decoration:none;margin:1.5rem 0}
img{display:block;width:100%;max-width:16rem;height:auto;margin:1.5rem auto;border-radius:12px}li{margin:.5rem 0}ol{padding-left:1.4rem}
</style></head><body><h1>Energia Reale</h1><p>Versione ${version.name}, Amazfit T-Rex 3 Pro 44 mm</p>
<a class="b" href="${png}" download="${png}">Salva il codice</a>
<ol><li>Salva il codice la prima volta: resta valido per tutti gli aggiornamenti.</li>
<li>In Zepp apri il tuo orologio, poi Modalità sviluppatore e Scansiona.</li>
<li>Nella schermata della fotocamera apri la galleria e scegli l'immagine.</li></ol>
<img src="${png}" alt="Codice QR per installare l'app" width="256" height="256"></body></html>
`
)
console.log(url)
