# Energia Reale

App per Amazfit T-Rex 3 Pro (44 mm) che ricalcola energia (0-100) e calorie da battito, stress, sonno e passi. I dati restano sull'orologio e nell'app Zepp del telefono, che li riceve via Bluetooth; escono solo se condividi tu un codice QR. Non è un dispositivo medico.

## Installazione
1. In Zepp: Profilo > Impostazioni > Informazioni, tocca 7 volte l'icona Zepp per attivare la modalità sviluppatore.
2. Apri https://giovannideluca07-max.github.io/energia-reale/ sul telefono e salva il codice. In Zepp: Modalità sviluppatore > Scansiona, poi scegli l'immagine dalla galleria.
3. Apri "Energia Reale" sull'orologio e accetta i permessi. Riapri l'app dopo 15 minuti: in fondo deve comparire il numero di registrazioni.

Ogni push su `main` esegue le prove, compila e aggiorna la pagina (`.github/workflows/pubblica.yml`). In alternativa, da computer con Node.js: `npm ci`, `npm install -g @zeppos/zeus-cli`, `zeus login`, `zeus preview`.

In Zepp imposta il battito ogni minuto, attiva il monitoraggio dello stress e controlla peso, altezza, età e sesso nel profilo.

## Calibrazione
- Mattina e sera, tocca da 1 a 5 "Quanta energia senti?".
- Sul telefono, apri le impostazioni di "Energia Reale" in Zepp: statistiche e "Condividi con Claude" (codice con gli ultimi 5 giorni). In alternativa, sull'orologio "Esporta QR": "Altro giorno" scorre gli ultimi 7 giorni. Se il codice non si legge, "Cambia disegno" più in basso. Contiene dati sulla salute, età, peso e altezza: usa un lettore QR che non li invii online.

## Struttura
- `lib/engine.js`: formule; tutti i coefficienti sono in `PARAMS`
- `lib/record.js`, `app-service/recorder.js`: registrazione periodica in background
- `lib/model.js`: ricalcolo dei giorni ed esportazione
- `lib/qrcode.js`: qrcode-generator 2.0.4 di Kazuhiko Arase, licenza MIT
- `pages/`: schermate dell'orologio
- `app-side/`, `setting/`, `lib/giorni.js`: ricezione dei dati e statistiche sul telefono, dentro Zepp
- `npm test`: test delle formule
