import { BaseSideService } from '@zeppos/zml/base-side'
import { addDay } from '../lib/giorni'

// Riceve i giorni dall'orologio e li tiene sul telefono, dentro Zepp. Non usa internet.
AppSideService(
  BaseSideService({
    onRequest(req, res) {
      if (!req || req.method !== 'giorno') return res('richiesta sconosciuta')
      const store = settings.settingsStorage
      store.setItem('giorni', addDay(store.getItem('giorni'), req.params.key, req.params.text))
      store.setItem('aggiornato', '' + Date.now())
      res(null, 'ok')
    },
  })
)
