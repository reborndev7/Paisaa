// Deterministic, category-agnostic color generator.
// Hashes the category name into a stable color. Vibrant-but-friendly palette —
// sage / apricot / lavender / coral / gold family so charts and category cards
// feel playful without clashing with the calm paisaa surfaces. Must be solid
// hexes (never var()) because callers append alpha as `${color}24`.
const PALETTE = [
  '#6FB89A', '#F2A968', '#B291E6', '#6FA8E0', '#F0C04E',
  '#4FA383', '#EE7A56', '#EC85A6', '#A6C24E', '#4FB8AE',
  '#C77CDC', '#E8A24E', '#5E97DC', '#F09359', '#7FC266',
  '#DE73B0', '#4F9C86', '#F2B44E', '#6E9AD8', '#E8825E',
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
