export const ENTITY_TYPE_BOOST = Object.freeze({ guide: 16, combo: 14, tool: 10, skill: 8 });
export const GROUP_ORDER = Object.freeze([
  { type: "guide", label: "实战攻略" },
  { type: "combo", label: "一键连招" },
  { type: "skill", label: "途径机制" },
  { type: "tool", label: "S2 计算器" },
]);

export const OFFLINE_QUICK_LINKS = Object.freeze(
  [
    ["offline-home", "首页 · 魔女攻略", "index.html", "最新实战攻略、连招码与计算器入口", "首页 魔女"],
    ["offline-gvg", "魔女 GVG 实战", "gvg.html", "远近双流派 GVG 攻略", "gvg pvp 血之花 杀机 灾厄"],
    ["offline-pve", "魔女 PVE 副本", "pve.html", "团本实测与对怪机制", "pve 副本 圣典"],
    ["offline-combos", "一键连招码库", "combos.html", "魔女/观众/歌颂者连招码", "连招 导入码 观众 歌颂者"],
    ["offline-calc", "S2 属性计算器", "calculator.html", "8 副本收益、PVP 与 OCR", "计算器 破防 穿刺 ocr"],
    ["offline-mech", "魔女技能与机制速查", "mechanics.html", "实机演示与 20 技能倍率", "机制 技能 倍率 实机"],
    ["offline-singer", "歌颂者往期攻略", "singer.html", "6 篇留档与 5 套连招", "歌颂者 留档"],
  ].map(([id, title, url, summary, keywords]) => Object.freeze({ id, title, url, summary, keywords })),
);

export const normalizeSearchText = (s) => String(s ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
export const tokenizeSearchQuery = (q) => {
  const n = normalizeSearchText(q);
  return n ? n.split(/\s+/).filter(Boolean) : [];
};

export function scoreSearchItem(item, tokens) {
  if (!item || !tokens.length) return 0;
  const title = normalizeSearchText(item.title);
  const tags = Array.isArray(item.tags) ? item.tags.map(normalizeSearchText) : [];
  const summary = normalizeSearchText(item.summary);
  const keywords = normalizeSearchText(item.keywords);
  const code = normalizeSearchText(item.code);
  let total = 0;
  for (const tok of tokens) {
    let s = title === tok ? 140 : title.startsWith(tok) ? 110 : title.includes(tok) ? 85 : 0;
    for (const tag of tags) s = Math.max(s, tag === tok ? 75 : tag.includes(tok) ? 55 : 0);
    if (summary.includes(tok)) s = Math.max(s, 40);
    if (keywords.includes(tok)) s = Math.max(s, 28);
    if (code && code.includes(tok)) s = Math.max(s, 20);
    if (!s) return 0;
    total += s;
  }
  if (tokens.length > 1 && (title.includes(tokens.join(" ")) || title.replaceAll(" ", "").includes(tokens.join("")))) total += 45;
  return total + (ENTITY_TYPE_BOOST[item.type] || 0);
}

export function searchIndexItems(indexData, query, { limit = 24, type = "" } = {}) {
  const tokens = tokenizeSearchQuery(query);
  if (!tokens.length) return [];
  const out = [];
  for (const item of Array.isArray(indexData?.items) ? indexData.items : []) {
    if (type && item.type !== type) continue;
    const score = scoreSearchItem(item, tokens);
    if (score > 0) out.push({ item, score });
  }
  out.sort((a, b) => (b.score !== a.score ? b.score - a.score : String(a.item.title || "").localeCompare(String(b.item.title || ""), "zh-Hans-CN")));
  return out.slice(0, Math.max(1, limit)).map((e) => ({ ...e.item, score: e.score }));
}

export const getDefaultBrowseItems = (indexData, type = "") => {
  const items = Array.isArray(indexData?.items) ? indexData.items : [];
  return type ? items.filter((i) => i.type === type).slice(0, 12) : ["guide", "combo", "tool", "skill"].flatMap((t) => items.filter((i) => i.type === t).slice(0, 4));
};

export function groupSearchResults(items) {
  const map = new Map(GROUP_ORDER.map((g) => [g.type, []]));
  for (const item of items || []) map.get(item.type)?.push(item);
  return GROUP_ORDER.map((g) => ({ type: g.type, label: g.label, items: map.get(g.type) || [] })).filter((g) => g.items.length > 0);
}

export function filterOfflineLinks(query) {
  const tokens = tokenizeSearchQuery(query);
  if (!tokens.length) return [...OFFLINE_QUICK_LINKS];
  return OFFLINE_QUICK_LINKS.filter((i) => {
    const hay = normalizeSearchText(`${i.title} ${i.summary} ${i.keywords}`);
    return tokens.every((t) => hay.includes(t));
  });
}
