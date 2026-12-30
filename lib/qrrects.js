import qrcode from './qrcode'

// Caratteri alfanumerici contenuti in un QR di livello L, versioni 1, 2, 3...
const CAPACITY = [25, 47, 77, 114, 154, 195, 224, 279, 335, 395, 468, 535, 619, 667, 758]

// Matrice QR come rettangoli neri in un elenco piatto (colonna, riga, larghezza, altezza, colonna...), unendo i moduli vicini.
export function qrRects(text) {
  const q = qrcode(CAPACITY.findIndex((c) => text.length <= c) + 1, 'L')
  q.addData(text, 'Alphanumeric')
  q.make(3)
  const n = q.getModuleCount()
  const used = new Uint8Array(n * n)
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) used[r * n + c] = !q.isDark(r, c)
  const free = (r, c) => c < n && r < n && !used[r * n + c]
  const rects = []
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      if (!free(r, c)) continue
      let w = 1
      let h = 1
      while (free(r, c + w)) w++
      if (w === 1) while (free(r + h, c)) h++
      for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) used[y * n + x] = 1
      rects.push(c, r, w, h)
    }
  return { n, rects }
}
