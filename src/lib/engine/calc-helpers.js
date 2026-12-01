export const LED_PRESETS = {
  red:    { name: 'Merah (Standard Red)', vf: 1.9 },
  green:  { name: 'Hijau (Standard Green)', vf: 2.2 },
  yellow: { name: 'Kuning (Amber/Yellow)', vf: 2.1 },
  blue:   { name: 'Biru (High-Bright Blue)', vf: 3.2 },
  white:  { name: 'Putih (Bright White)', vf: 3.2 },
  custom: { name: 'Kustom V_f (Manual)', vf: 2.0 }
}

const E12_BASE = [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2]

export function findNearestE12(targetOhms) {
  if (targetOhms <= 0) return 0
  const decade = Math.pow(10, Math.floor(Math.log10(targetOhms)))
  const normalized = targetOhms / decade
  let closest = E12_BASE[0]
  let minDiff = Math.abs(normalized - closest)
  for (const val of E12_BASE) {
    const diff = Math.abs(normalized - val)
    if (diff < minDiff) {
      minDiff = diff
      closest = val
    }
  }
  return Math.round(closest * decade)
}
