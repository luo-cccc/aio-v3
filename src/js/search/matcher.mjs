const F = Object.freeze;
const A = (v) => (Array.isArray(v) ? v : []);
const N = (s) => String(s ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

export const ENTITY_TYPE_BOOST = F({ guide: 16, combo: 14, tool: 10, skill: 8 });
export const GROUP_ORDER = F([
  { type: "guide", label: "实战攻略" },
  { type: "combo", label: "一键连招" },
  { type: "skill", label: "途径机制" },
  { type: "tool", label: "S2 计算器" },
]);

export const OFFLINE_QUICK_LINKS = F(
  [
    ["offline-home", "首页 · 魔女攻略", "index.html", "最新实战攻略、连招码与计算器入口", "首页 魔女"],
    ["offline-gvg", "魔女 GVG 实战", "gvg.html", "远近双流派 GVG 攻略", "gvg pvp 血之花 杀机 灾厄"],
    ["offline-pve", "魔女 PVE 副本", "pve.html", "团本实测与对怪机制", "pve 副本 圣典"],
    ["offline-combos", "一键连招码库", "combos.html", "魔女/观众/歌颂者连招码", "连招 导入码 观众 歌颂者"],
    ["offline-calc", "S2 属性计算器", "calculator.html", "8 副本收益、PVP 与 OCR", "计算器 破防 穿刺 ocr"],
    ["offline-mech", "魔女技能与机制速查", "mechanics.html", "实机演示与 20 技能倍率", "机制 技能 倍率 实机"],
    ["offline-singer", "歌颂者往期攻略", "singer.html", "6 篇留档与 5 套连招", "歌颂者 留档"],
  ].map(([id, title, url, summary, keywords]) => F({ id, title, url, summary, keywords })),
);

export const normalizeSearchText = N;
export const tokenizeSearchQuery = (q) => N(q).split(" ").filter(Boolean);

export function scoreSearchItem(it, ts) {
  if (!it || !ts.length) return 0;
  const [ti, sm, kw, cd] = [it.title, it.summary, it.keywords, it.code].map(N);
  const tg = A(it.tags).map(N);
  let sum = 0;
  for (const t of ts) {
    const inc = (v) => v.includes(t);
    let s = ti === t ? 140 : ti.startsWith(t) ? 110 : inc(ti) ? 85 : 0;
    for (const g of tg) s = Math.max(s, g === t ? 75 : inc(g) ? 55 : 0);
    if (s < 40 && inc(sm)) s = 40;
    if (s < 28 && inc(kw)) s = 28;
    if (s < 20 && cd && inc(cd)) s = 20;
    if (!s) return 0;
    sum += s;
  }
  if (ts.length > 1 && (ti.includes(ts.join(" ")) || ti.replaceAll(" ", "").includes(ts.join("")))) sum += 45;
  return sum + (ENTITY_TYPE_BOOST[it.type] || 0);
}

export function searchIndexItems(d, q, { limit = 24, type = "" } = {}) {
  const ts = tokenizeSearchQuery(q);
  return ts.length
    ? A(d?.items)
        .flatMap((it) => {
          if (type && it.type !== type) return [];
          const score = scoreSearchItem(it, ts);
          return score > 0 ? [{ ...it, score }] : [];
        })
        .sort((a, b) => b.score - a.score || String(a.title || "").localeCompare(String(b.title || ""), "zh-Hans-CN"))
        .slice(0, Math.max(1, limit))
    : [];
}

export const getDefaultBrowseItems = (d, t = "") => {
  const ls = A(d?.items);
  return t ? ls.filter((i) => i.type === t).slice(0, 12) : ["guide", "combo", "tool", "skill"].flatMap((k) => ls.filter((i) => i.type === k).slice(0, 4));
};

export function groupSearchResults(items) {
  const m = new Map(GROUP_ORDER.map((g) => [g.type, []]));
  for (const it of items || []) m.get(it.type)?.push(it);
  return GROUP_ORDER.map((g) => ({ ...g, items: m.get(g.type) })).filter((g) => g.items.length);
}

export function filterOfflineLinks(q) {
  const ts = tokenizeSearchQuery(q);
  return ts.length ? OFFLINE_QUICK_LINKS.filter((i) => ts.every((t) => N(`${i.title} ${i.summary} ${i.keywords}`).includes(t))) : [...OFFLINE_QUICK_LINKS];
}
