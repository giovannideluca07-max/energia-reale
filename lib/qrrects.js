import qrcode from './qrcode'

// Matrice QR come rettangoli neri [colonna, riga, larghezza, altezza], unendo i moduli vicini.
export function qrRects(text) {
  const q = qrcode(0, 'L')
  q.addData(text, 'Alphanumeric')
  q.make()
  const n = q.getModuleCount()
  const used = new Array(n * n).fill(false)
  const free = (r, c) => c < n && r < n && !used[r * n + c] && q.isDark(r, c)
  const rects = []
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      if (!free(r, c)) continue
      let w = 1
      let h = 1
      while (free(r, c + w)) w++
      if (w === 1) while (free(r + h, c)) h++
      for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) used[y * n + x] = true
      rects.push([c, r, w, h])
    }
  return { n, rects }
}
