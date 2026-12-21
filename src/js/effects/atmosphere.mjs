import { clamp, isHoverFine, isReducedMotion, onMediaChange, queryMedia } from "../core/dom.mjs";

const AURA_R = 185;
const AURA_R2 = AURA_R * AURA_R;
const LINK_D = 130;
const LINK_D2 = LINK_D * LINK_D;
const IGNORE_SEL = 'a, button, aside, input, summary, [role="tab"]';

export function initHeroAtmosphere(root = document) {
  const canvases = Array.from(root.querySelectorAll("[data-hero-atmosphere]"));
  if (!canvases.length) return () => {};

  const sprites = new Map();
  const getSprite = (rgb) => {
    if (sprites.has(rgb)) return sprites.get(rgb);
    const s = 32;
    const off = document.createElement("canvas");
    off.width = s;
    off.height = s;
    const c = off.getContext("2d");
    if (c) {
      const g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
      g.addColorStop(0, `rgba(${rgb},1)`);
      g.addColorStop(0.28, `rgba(${rgb},0.72)`);
      g.addColorStop(0.62, `rgba(${rgb},0.16)`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      c.fillStyle = g;
      c.fillRect(0, 0, s, s);
    }
    sprites.set(rgb, off);
    return off;
  };

  const cleanups = [];
  const reducedMql = queryMedia("(prefers-reduced-motion: reduce)");
  const hoverMql = queryMedia("(hover: hover) and (pointer: fine)");

  for (const canvas of canvases) {
    const hero = canvas.closest(".hero-cinema, .section-cinema-hero") || canvas.parentElement;
    const ctx = hero ? canvas.getContext("2d") : null;
    if (!hero || !ctx) continue;

    const isInner = canvas.classList.contains("hero-atmosphere--inner");
    const theme =
      canvas.getAttribute("data-atmosphere-theme") ||
      (document.body?.getAttribute("data-theme") === "singer" ? "gold" : "crimson");
    const isGold = theme === "gold";
    const count = isGold ? 38 : isInner ? 28 : 48;

    const particles = Array.from({ length: count }, (_, i) => {
      const accent = isGold ? i % 3 !== 0 : i % 3 === 1;
      const color = isGold
        ? i % 5 === 0
          ? "255,244,214"
          : accent
            ? "242,214,153"
            : "216,180,110"
        : accent
          ? i % 6 === 1
            ? "232,72,104"
            : "196,48,79"
          : "244,242,237";
      const r = accent ? 1.15 + Math.random() * 1.25 : 0.85 + Math.random() * 1.2;
      return {
        x: Math.random(),
        y: Math.random(),
        r,
        hr: r * (2.5 + Math.random() * 1.4),
        vy: isGold ? 0.14 + Math.random() * 0.24 : 0.18 + Math.random() * 0.34,
        vx: (Math.random() - 0.5) * (isGold ? 0.08 : 0.14),
        ph: Math.random() * Math.PI * 2,
        d: 0.35 + Math.random() * 0.75,
        a: accent ? 0.26 + Math.random() * 0.3 : 0.16 + Math.random() * 0.26,
        accent,
        color,
        sp: getSprite(color),
        dx: 0,
        dy: 0,
      };
    });

    const ripples = [];
    let w = 0;
    let h = 0;
    let cLeft = 0;
    let cTop = 0;
    let dpr = 1;
    let inView = true;
    let rafId = 0;
    let lastT = 0;
    let tPx = 0;
    let tPy = 0;
    let cPx = 0;
    let cPy = 0;
    let mx = 0;
    let my = 0;
    let inside = false;

    const resize = () => {
      const rect = hero.getBoundingClientRect();
      const nw = hero.clientWidth || Math.round(rect.width);
      const nh = hero.clientHeight || Math.round(rect.height);
      cLeft = rect.left;
      cTop = rect.top + (window.scrollY || 0);
      if (nw <= 0 || nh <= 0) return;
      const ndpr = Math.min(window.devicePixelRatio || 1, 1.5);
      if (nw === w && nh === h && ndpr === dpr) return;
      const init = w === 0;
      const pw = w || nw;
      const ph = h || nh;
      w = nw;
      h = nh;
      dpr = ndpr;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const p of particles) {
        p.x = init ? p.x * w : (p.x / pw) * w;
        p.y = init ? p.y * h : (p.y / ph) * h;
      }
    };

    const shouldRun = () => inView && !document.hidden && !isReducedMotion() && w > 0 && h > 0;

    const stop = (clear = false) => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (clear) {
        ripples.length = 0;
        inside = false;
        if (w > 0 && h > 0) ctx.clearRect(0, 0, w, h);
      }
    };

    const draw = (now) => {
      rafId = 0;
      if (!shouldRun()) return stop(isReducedMotion() || document.hidden);
      const dt = lastT ? Math.min(33, Math.max(8, now - lastT)) : 16.667;
      lastT = now;
      const k = dt / 16.667;
      cPx += (tPx - cPx) * 0.07;
      cPy += (tPy - cPy) * 0.07;
      ctx.clearRect(0, 0, w, h);

      const actRip = [];
      for (let i = ripples.length - 1; i >= 0; i -= 1) {
        const rip = ripples[i];
        const t = (now - rip.start) / rip.dur;
        if (t >= 1) {
          ripples.splice(i, 1);
          continue;
        }
        const ct = Math.max(0, t);
        actRip.push({
          x: rip.x,
          y: rip.y,
          rad: 12 + 228 * (1 - Math.pow(1 - ct, 3)),
          alpha: 0.44 * (1 - ct),
          str: (1 - ct) * 1.15 * k,
          ang: rip.ang,
        });
      }

      const near = [];
      const aura = !isGold && inside && isHoverFine();

      for (const p of particles) {
        p.y -= p.vy * k;
        p.x += (p.vx + Math.sin(now * 0.00075 + p.ph) * 0.11) * k;
        for (const rip of actRip) {
          const dx = p.x - rip.x;
          const dy = p.y - rip.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 1 && Math.abs(dist - rip.rad) < 26) {
            p.x += (dx / dist) * rip.str;
            p.y += (dy / dist) * rip.str;
          }
        }
        if (p.y < -8) {
          p.y = h + 8;
          p.x = Math.random() * w;
        }
        if (p.x < -10) p.x = w + 10;
        else if (p.x > w + 10) p.x = -10;

        const dx = p.x + cPx * p.d * 18;
        const dy = p.y + cPy * p.d * 12;
        p.dx = dx;
        p.dy = dy;

        if (aura) {
          const d2 = (dx - mx) * (dx - mx) + (dy - my) * (dy - my);
          if (d2 <= AURA_R2) near.push({ p, dist: Math.sqrt(d2) });
        }

        const ea = p.a * (0.78 + 0.22 * Math.sin(now * 0.0018 + p.ph));
        ctx.globalAlpha = Math.min(1, ea * 0.85);
        ctx.drawImage(p.sp, dx - p.hr, dy - p.hr, p.hr * 2, p.hr * 2);

        const ang = p.ph * 0.4 + Math.sin(now * 0.0009 + p.ph) * 0.35;
        const cos = Math.cos(ang);
        const sin = Math.sin(ang);
        const rx = p.r * 0.85;
        const ry = p.r * (isGold ? 1.55 : 2.15);
        ctx.globalAlpha = Math.min(1, ea * 1.15);
        ctx.beginPath();
        ctx.moveTo(dx + sin * ry, dy - cos * ry);
        ctx.lineTo(dx + cos * rx, dy + sin * rx);
        ctx.lineTo(dx - sin * ry, dy + cos * ry);
        ctx.lineTo(dx - cos * rx, dy - sin * rx);
        ctx.closePath();
        ctx.fillStyle = `rgb(${p.color})`;
        ctx.fill();
      }

      if (aura && near.length) {
        ctx.lineWidth = 0.65;
        for (let i = 0; i < near.length; i += 1) {
          for (let j = i + 1; j < near.length; j += 1) {
            const a = near[i];
            const b = near[j];
            const d2 = (a.p.dx - b.p.dx) ** 2 + (a.p.dy - b.p.dy) ** 2;
            if (d2 > LINK_D2) continue;
            const la = (1 - Math.sqrt(d2) / LINK_D) * (1 - Math.max(a.dist, b.dist) / AURA_R) * 0.36;
            if (la <= 0.01) continue;
            ctx.globalAlpha = la;
            ctx.strokeStyle = a.p.accent || b.p.accent ? "rgb(196,48,79)" : "rgb(244,242,237)";
            ctx.beginPath();
            ctx.moveTo(a.p.dx, a.p.dy);
            ctx.lineTo(b.p.dx, b.p.dy);
            ctx.stroke();
          }
        }
        near.sort((a, b) => a.dist - b.dist);
        for (let i = 0; i < Math.min(12, near.length); i += 1) {
          const it = near[i];
          const la = (1 - it.dist / AURA_R) * 0.4;
          if (la <= 0.01) continue;
          ctx.globalAlpha = la;
          ctx.strokeStyle = it.p.accent ? "rgb(232,72,104)" : "rgb(244,242,237)";
          ctx.beginPath();
          ctx.moveTo(mx, my);
          ctx.lineTo(it.p.dx, it.p.dy);
          ctx.stroke();
        }
      }

      if (actRip.length) {
        ctx.lineWidth = 1.1;
        for (const rip of actRip) {
          for (const [sides, rad, off, alpha, col] of [
            [8, rip.rad, 0, rip.alpha, "rgb(232,72,104)"],
            [4, rip.rad * 0.68, Math.PI / 4, rip.alpha * 0.62, "rgb(244,242,237)"],
          ]) {
            ctx.globalAlpha = alpha;
            ctx.strokeStyle = col;
            ctx.beginPath();
            for (let s = 0; s < sides; s += 1) {
              const th = rip.ang + off + (s * Math.PI * 2) / sides;
              const vx = rip.x + Math.cos(th) * rad;
              const vy = rip.y + Math.sin(th) * rad;
              if (s === 0) ctx.moveTo(vx, vy);
              else ctx.lineTo(vx, vy);
            }
            ctx.closePath();
            ctx.stroke();
          }
        }
      }

      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(draw);
    };

    const sync = () => {
      if (shouldRun()) {
        if (!rafId) {
          lastT = 0;
          rafId = requestAnimationFrame(draw);
        }
      } else {
        stop(isReducedMotion() || document.hidden);
      }
    };

    const onResize = () => {
      resize();
      sync();
    };
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(onResize) : null;
    if (ro) ro.observe(hero);
    else {
      resize();
      window.addEventListener("resize", onResize, { passive: true });
    }

    const io =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver(
            (entries) => {
              for (const e of entries) {
                if (e.target === hero) {
                  inView = e.isIntersecting;
                  sync();
                }
              }
            },
            { threshold: 0.01 },
          )
        : null;
    io?.observe(hero);

    const onMove = (e) => {
      if (!isHoverFine() || isReducedMotion() || e.pointerType === "touch" || w <= 0 || h <= 0) return;
      mx = e.clientX - cLeft;
      my = e.clientY + (window.scrollY || 0) - cTop;
      inside = true;
      tPx = clamp((mx / w - 0.5) * 2, -1, 1);
      tPy = clamp((my / h - 0.5) * 2, -1, 1);
    };
    const onDown = (e) => {
      if (isGold || isReducedMotion() || document.hidden || !inView || w <= 0 || h <= 0) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (e.target?.closest?.(IGNORE_SEL)) return;
      if (ripples.length >= 5) ripples.shift();
      ripples.push({
        x: e.clientX - cLeft,
        y: e.clientY + (window.scrollY || 0) - cTop,
        start: performance.now(),
        dur: 720,
        ang: Math.random() * Math.PI * 0.25,
      });
    };
    const leave = () => {
      inside = false;
      tPx = 0;
      tPy = 0;
    };
    const onHover = () => {
      if (!isHoverFine()) leave();
    };

    hero.addEventListener("pointermove", onMove, { passive: true });
    hero.addEventListener("pointerdown", onDown, { passive: true });
    hero.addEventListener("pointerleave", leave, { passive: true });
    hero.addEventListener("pointercancel", leave, { passive: true });
    document.addEventListener("visibilitychange", sync);
    const offR = onMediaChange(reducedMql, sync);
    const offH = onMediaChange(hoverMql, onHover);
    sync();

    cleanups.push(() => {
      stop(true);
      ro?.disconnect();
      io?.disconnect();
      if (!ro) window.removeEventListener("resize", onResize);
      hero.removeEventListener("pointermove", onMove);
      hero.removeEventListener("pointerdown", onDown);
      hero.removeEventListener("pointerleave", leave);
      hero.removeEventListener("pointercancel", leave);
      document.removeEventListener("visibilitychange", sync);
      offR();
      offH();
    });
  }

  return () => {
    for (const fn of cleanups) fn();
  };
}
