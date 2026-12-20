import { expandAncestorDetails, isReducedMotion, normalizeText } from "./dom.mjs";

export function initFilters() {
  for (const scope of document.querySelectorAll("[data-filter-scope]")) {
    const group = scope.querySelector("[data-filter-group]");
    const input = scope.querySelector("[data-filter-search]");
    const items = Array.from(scope.querySelectorAll("[data-filter-item], [data-guide-item]"));
    const branches = Array.from(scope.querySelectorAll("[data-filter-branch]"));
    const status = scope.querySelector("[data-filter-status]");
    const emptyBox = scope.querySelector("[data-filter-empty]");
    const resetBtn = scope.querySelector("[data-filter-reset]");
    const unit = scope.getAttribute("data-filter-unit") || "项";
    const btns = group ? Array.from(group.querySelectorAll("[data-filter-tag]")) : [];
    if (!items.length) continue;

    let tag = btns.find((b) => b.getAttribute("aria-pressed") === "true")?.getAttribute("data-filter-tag") || "全部";
    const cache = new WeakMap();
    for (const it of items) cache.set(it, normalizeText(`${it.getAttribute("data-tags") || ""} ${it.textContent || ""}`));

    const apply = () => {
      const q = normalizeText(input?.value || "");
      let n = 0;
      for (const b of btns) b.setAttribute("aria-pressed", String(b.getAttribute("data-filter-tag") === tag));
      for (const it of items) {
        const tags = (it.getAttribute("data-tags") || "").split(",").map((t) => t.trim()).filter(Boolean);
        const ok = (tag === "全部" || tags.includes(tag)) && (!q || (cache.get(it) || "").includes(q));
        it.hidden = !ok;
        if (ok) {
          if (it.hasAttribute("data-reveal")) it.setAttribute("data-reveal-state", "done");
          n += 1;
        }
      }
      for (const br of branches) {
        br.hidden = !Array.from(br.querySelectorAll("[data-filter-item], [data-guide-item]")).some((e) => !e.hidden);
      }
      if (emptyBox) emptyBox.hidden = n > 0;
      if (status) {
        status.textContent = !n
          ? "未找到匹配条目"
          : tag === "全部" && !q
            ? `当前显示全部 ${n} ${unit}`
            : `${[tag !== "全部" ? `分类「${tag}」` : "", q ? `关键词「${input.value.trim()}」` : ""].filter(Boolean).join(" · ")}，共 ${n} ${unit}`;
      }
    };

    const reset = () => {
      tag = "全部";
      if (input) input.value = "";
      apply();
    };
    group?.addEventListener("click", (e) => {
      const t = e.target?.closest?.("[data-filter-tag]")?.getAttribute("data-filter-tag");
      if (t) {
        tag = t;
        apply();
      }
    });
    input?.addEventListener("input", apply);
    resetBtn?.addEventListener("click", () => {
      reset();
      (input || btns[0])?.focus?.();
    });
    scope.addEventListener("filter:reset", reset);
  }
}

export function revealHashTarget(rawHash = window.location?.hash || "") {
  if (!rawHash || rawHash.length < 2) return null;
  let id = rawHash.slice(1);
  try {
    id = decodeURIComponent(id);
  } catch {
    // Keep raw fragment
  }
  const target = document.getElementById(id);
  if (!target) return null;

  const openedDetails = expandAncestorDetails(target);
  const scope = target.closest?.("[data-filter-scope]");
  if (scope && (target.hidden || target.closest?.("[hidden]"))) {
    scope.dispatchEvent(typeof CustomEvent === "function" ? new CustomEvent("filter:reset") : { type: "filter:reset" });
  }
  if (target.hasAttribute?.("data-reveal")) target.setAttribute("data-reveal-state", "done");

  const isComboTarget =
    id.startsWith("combo-") || id.startsWith("sk-") || Boolean(target.matches?.(".combo-row, [data-combo-card], .skill-row"));
  const scrollTo = (block) => {
    const run = () => target.scrollIntoView?.({ behavior: isReducedMotion() ? "auto" : "smooth", block });
    typeof requestAnimationFrame === "function" ? requestAnimationFrame(run) : run();
  };

  if (isComboTarget) {
    clearTimeout(revealHashTarget._timers.get(target));
    target.classList.remove("is-highlighted");
    void target.offsetWidth;
    target.classList.add("is-highlighted");
    scrollTo("center");
    revealHashTarget._timers.set(target, setTimeout(() => target.classList.remove("is-highlighted"), 2600));
  } else if (openedDetails) scrollTo("start");
  return { target, openedDetails, isComboTarget };
}

revealHashTarget._timers = new WeakMap();

export function initHashReveal() {
  const fn = () => revealHashTarget(window.location?.hash || "");
  fn();
  window.addEventListener("hashchange", fn);
  return () => window.removeEventListener("hashchange", fn);
}
