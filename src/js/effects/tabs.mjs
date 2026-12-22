import { isReducedMotion } from "../core/dom.mjs";

const timers = new WeakMap();

function pulseEntering(panel) {
  clearTimeout(timers.get(panel));
  panel.classList.remove("is-entering");
  if (isReducedMotion()) return;
  panel.classList.add("is-entering");
  timers.set(panel, setTimeout(() => panel.classList.remove("is-entering"), 550));
}

function replayStrokeDraw(panel) {
  if (!panel || isReducedMotion()) return;
  for (const svg of panel.querySelectorAll(".grimoire-glyph, [data-stroke-replay]")) {
    svg.classList.remove("is-drawing");
    void svg.getBoundingClientRect?.();
    svg.classList.add("is-drawing");
  }
}

export function initSequenceTabs(root = document) {
  const stages = Array.from(root.querySelectorAll("[data-sequence-stage]"));
  if (!stages.length) return () => {};
  const cleanups = [];

  for (const stage of stages) {
    const tabs = Array.from(stage.querySelectorAll("[data-sequence-tab]"));
    const panels = Array.from(stage.querySelectorAll("[data-sequence-panel]"));
    const slider = stage.querySelector("[data-tab-slider]");
    if (!tabs.length || tabs.length !== panels.length) continue;

    let activeIndex = Math.max(0, tabs.findIndex((t) => t.getAttribute("aria-selected") === "true"));

    const syncSlider = () => {
      const tab = tabs[activeIndex];
      if (!slider || !tab) return;
      const w = tab.offsetWidth || 0;
      const h = tab.offsetHeight || 0;
      if (w <= 0 || h <= 0) return;
      const x = tab.offsetLeft || 0;
      const y = tab.offsetTop || 0;
      slider.style.setProperty("--tab-x", `${x}px`);
      slider.style.setProperty("--tab-y", `${y}px`);
      slider.style.setProperty("--tab-w", `${w}px`);
      slider.style.setProperty("--tab-h", `${h}px`);
    };

    const selectIndex = (next, focusTab = false) => {
      const changed = next !== activeIndex;
      activeIndex = next;
      tabs.forEach((tab, i) => {
        const on = i === next;
        tab.setAttribute("aria-selected", String(on));
        tab.setAttribute("tabindex", on ? "0" : "-1");
        if (on && focusTab) tab.focus?.();
      });
      panels.forEach((panel, i) => {
        const on = i === next;
        if (on) {
          panel.hidden = false;
          panel.removeAttribute("hidden");
          if (changed) {
            pulseEntering(panel);
            replayStrokeDraw(panel);
          }
        } else {
          clearTimeout(timers.get(panel));
          panel.classList.remove("is-entering");
          panel.hidden = "until-found";
          panel.setAttribute("hidden", "until-found");
        }
      });
      syncSlider();
      if (changed && typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
        const ev =
          typeof CustomEvent === "function"
            ? new CustomEvent("sequence:changed", { detail: { stage, activeIndex } })
            : { type: "sequence:changed", detail: { stage, activeIndex } };
        window.dispatchEvent(ev);
      }
    };

    tabs.forEach((tab, i) => {
      const onClick = () => selectIndex(i, false);
      const onKey = (e) => {
        let next = null;
        if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
        else if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
        else if (e.key === "Home") next = 0;
        else if (e.key === "End") next = tabs.length - 1;
        if (next !== null) {
          e.preventDefault();
          selectIndex(next, true);
        }
      };
      tab.addEventListener("click", onClick);
      tab.addEventListener("keydown", onKey);
      cleanups.push(() => {
        tab.removeEventListener("click", onClick);
        tab.removeEventListener("keydown", onKey);
      });
    });

    panels.forEach((panel, i) => {
      const onMatch = () => selectIndex(i, false);
      panel.addEventListener("beforematch", onMatch);
      cleanups.push(() => panel.removeEventListener("beforematch", onMatch));
    });

    syncSlider();
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(syncSlider);
    document.fonts?.ready?.then(syncSlider).catch(() => {});

    if (slider) {
      const track = slider.parentElement;
      const ro = track && typeof ResizeObserver === "function" ? new ResizeObserver(syncSlider) : null;
      if (ro) {
        ro.observe(track);
        for (const t of tabs) ro.observe(t);
      }
      let rRaf = 0;
      const onResize = () => {
        if (rRaf) return;
        rRaf = requestAnimationFrame(() => {
          rRaf = 0;
          syncSlider();
        });
      };
      window.addEventListener("resize", onResize, { passive: true });
      cleanups.push(() => {
        ro?.disconnect();
        window.removeEventListener("resize", onResize);
      });
    }
  }

  return () => {
    for (const fn of cleanups) fn();
  };
}
