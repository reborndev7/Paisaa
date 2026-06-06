// Deterministic, category-agnostic color generator.
// Hashes the category name into a hue and picks a saturation/lightness pair
// that stays inside the app's pastel-on-light palette range.
const PALETTE = [
  '#3B82F6', '#10B981', '#F59E0B', '#8B5CF6', '#EF4444',
  '#06B6D4', '#EC4899', '#22C55E', '#6366F1', '#F97316',
  '#0EA5E9', '#FB7185', '#14B8A6', '#A855F7', '#84CC16',
  '#DC2626', '#0D9488', '#E879F9', '#16A34A', '#2563EB',
]

function hashString(s) {
  let h = 0
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0
  }
  return h
}

export const CATEGORY_COLORS = new Proxy({}, {
  get(_, prop) { return PALETTE[hashString(String(prop)) % PALETTE.length] },
})

export const getCategoryColor = (cat) =>
  cat ? PALETTE[hashString(String(cat)) % PALETTE.length] : '#6B7280'
