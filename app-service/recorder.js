import { record } from '../lib/record'

AppService({
  onInit() {
    try {
      record()
    } catch (e) {
      console.log('registratore: ' + e)
    }
  },
})
