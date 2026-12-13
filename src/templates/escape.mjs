export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function escapeAttr(value) {
  return escapeHtml(value);
}

export function safeHref(url, fallback = "#") {
  const str = String(url ?? "").trim();
  if (!str) return fallback;
  if (/^(javascript|data|vbscript):/i.test(str)) return fallback;
  return str;
}

export function asArray(value) {
  return Array.isArray(value) ? value : [];
}

export function getComboItems(comboBucket) {
  if (!comboBucket) return [];
  if (Array.isArray(comboBucket.items)) return comboBucket.items;
  if (Array.isArray(comboBucket.combos)) return comboBucket.combos;
  return [];
}
