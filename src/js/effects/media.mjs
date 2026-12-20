import { isReducedMotion, onMediaChange, queryMedia } from "../core/dom.mjs";

export function initClipTheater(root = document) {
  const theaters = Array.from(root.querySelectorAll("[data-clip-theater]"));
  if (!theaters.length) return () => {};
  const cleanups = [];

  for (const theater of theaters) {
    const tabs = Array.from(theater.querySelectorAll("[data-clip-tab]"));
    const panels = Array.from(theater.querySelectorAll("[data-clip-panel]"));
    if (!tabs.length || tabs.length !== panels.length) continue;

    let activeIndex = Math.max(0, tabs.findIndex((t) => t.getAttribute("aria-selected") === "true"));

    const selectClip = (next, focusTab = false) => {
      activeIndex = next;
      tabs.forEach((tab, i) => {
        const on = i === next;
        tab.setAttribute("aria-selected", String(on));
        tab.setAttribute("tabindex", on ? "0" : "-1");
        if (on && focusTab) tab.focus?.();
      });
      panels.forEach((panel, i) => {
        const on = i === next;
        const video = panel.querySelector("video[data-autoplay-video]");
        if (on) {
          panel.hidden = false;
          if (video) {
            const r = theater.getBoundingClientRect();
            if (r.bottom > 0 && r.top < (window.innerHeight || 0)) {
              video.dispatchEvent(new CustomEvent("showcase:activated"));
            }
          }
        } else {
          if (video && !video.paused) video.pause();
          panel.hidden = true;
        }
      });
    };

    tabs.forEach((tab, i) => {
      const onClick = () => selectClip(i, false);
      const onKey = (e) => {
        let next = null;
        if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
        else if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
        else if (e.key === "Home") next = 0;
        else if (e.key === "End") next = tabs.length - 1;
        if (next !== null) {
          e.preventDefault();
          selectClip(next, true);
        }
      };
      tab.addEventListener("click", onClick);
      tab.addEventListener("keydown", onKey);
      cleanups.push(() => {
        tab.removeEventListener("click", onClick);
        tab.removeEventListener("keydown", onKey);
      });
    });
  }

  return () => {
    for (const fn of cleanups) fn();
  };
}

export function initShowcaseVideos(root = document) {
  const videos = Array.from(root.querySelectorAll("video[data-autoplay-video]"));
  if (!videos.length) return () => {};

  const userPaused = new WeakSet();
  const userForced = new WeakSet();
  const visible = new WeakSet();

  const syncBtn = (video, playing) => {
    if (!video.id) return;
    const esc = typeof CSS?.escape === "function" ? CSS.escape(video.id) : video.id.replace(/["\\]/g, "\\$&");
    const btn = document.querySelector(`[data-video-toggle="${esc}"]`);
    if (!btn) return;
    btn.setAttribute("data-playing", String(playing));
    const lbl = btn.querySelector(".video-toggle__text");
    if (lbl) lbl.textContent = playing ? "暂停演示" : "播放演示";
    const title = video.getAttribute("aria-label")?.replace(/\s*无声演示视频$/, "") || "演示视频";
    btn.setAttribute("aria-label", `${playing ? "暂停演示" : "播放演示"}：${title}`);
  };

  const tryPlay = (video) => {
    if (document.hidden || video.closest?.("[hidden]")) return;
    const p = video.play?.();
    if (p?.then) p.then(() => syncBtn(video, true)).catch(() => syncBtn(video, false));
    else syncBtn(video, !video.paused);
  };

  for (const video of videos) {
    video.removeAttribute("controls");
    video.addEventListener("play", () => syncBtn(video, true));
    video.addEventListener("pause", () => syncBtn(video, false));
    video.addEventListener("showcase:activated", () => {
      if (!isReducedMotion() && !userPaused.has(video)) tryPlay(video);
    });
    syncBtn(video, !video.paused);
  }

  const onToggle = (e) => {
    const btn = e.target?.closest?.("[data-video-toggle]");
    const video = btn ? document.getElementById(btn.getAttribute("data-video-toggle") || "") : null;
    if (!video) return;
    if (video.paused) {
      userPaused.delete(video);
      userForced.add(video);
      tryPlay(video);
    } else {
      userPaused.add(video);
      userForced.delete(video);
      video.pause();
    }
  };
  document.addEventListener("click", onToggle);

  const io =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              const v = entry.target;
              if (entry.isIntersecting && !v.closest?.("[hidden]")) {
                visible.add(v);
                if (!isReducedMotion() && !userPaused.has(v)) tryPlay(v);
              } else {
                visible.delete(v);
                if (!v.paused) v.pause();
              }
            }
          },
          { threshold: 0.3 },
        )
      : null;
  if (io) for (const v of videos) io.observe(v);

  const onVis = () => {
    if (document.hidden) {
      for (const v of videos) if (!v.paused) v.pause();
    } else if (!isReducedMotion()) {
      for (const v of videos) if (visible.has(v) && !userPaused.has(v) && !v.closest?.("[hidden]")) tryPlay(v);
    }
  };
  document.addEventListener("visibilitychange", onVis);

  const offR = onMediaChange(queryMedia("(prefers-reduced-motion: reduce)"), () => {
    if (isReducedMotion()) for (const v of videos) if (!userForced.has(v)) v.pause();
  });

  return () => {
    io?.disconnect();
    document.removeEventListener("click", onToggle);
    document.removeEventListener("visibilitychange", onVis);
    offR();
  };
}

export function initMediaTheater(root = document) {
  const stopT = initClipTheater(root);
  const stopV = initShowcaseVideos(root);
  return () => {
    stopT();
    stopV();
  };
}
