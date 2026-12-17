(() => {
  "use strict";

  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointerQuery = window.matchMedia("(pointer: fine)");
  const hoverFineQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
  const enterClassTimers = new WeakMap();

  function clamp01(value) {
    return Math.min(1, Math.max(0, value));
  }

  function clearEnterClass(el, className, onCleanup) {
    const rec = enterClassTimers.get(el);
    if (rec) {
      clearTimeout(rec.timer);
      el.removeEventListener("animationend", rec.onEnd);
      el.removeEventListener("animationcancel", rec.onEnd);
      enterClassTimers.delete(el);
    }
    el.classList.remove(className);
    if (onCleanup) onCleanup(el);
  }

  function triggerEnterClass(el, className, fallbackMs = 550, onCleanup = null) {
    if (!el) return;
    clearEnterClass(el, className, null);
    if (reducedMotionQuery.matches) {
      if (onCleanup) onCleanup(el);
      return;
    }
    el.classList.add(className);
    const onEnd = (event) => {
      if (event.target === el) clearEnterClass(el, className, onCleanup);
    };
    el.addEventListener("animationend", onEnd);
    el.addEventListener("animationcancel", onEnd);
    const timer = setTimeout(() => clearEnterClass(el, className, onCleanup), fallbackMs);
    enterClassTimers.set(el, { timer, onEnd });
  }

  /* ------------------------------------------------------------------------
     0. Hero Mirror-Silk & Fracture Ripple Canvas ([data-hero-atmosphere])
     ------------------------------------------------------------------------ */
  function initHeroAtmosphere() {
    const canvases = Array.from(document.querySelectorAll("[data-hero-atmosphere]"));
    if (!canvases.length) return;

    const spriteCache = new Map();
    const getMoteSprite = (rgb) => {
      if (spriteCache.has(rgb)) return spriteCache.get(rgb);
      const size = 32;
      const off = document.createElement("canvas");
      off.width = size;
      off.height = size;
      const octx = off.getContext("2d");
      if (octx) {
        const half = size / 2;
        const grad = octx.createRadialGradient(half, half, 0, half, half, half);
        grad.addColorStop(0, `rgba(${rgb}, 1)`);
        grad.addColorStop(0.28, `rgba(${rgb}, 0.72)`);
        grad.addColorStop(0.62, `rgba(${rgb}, 0.16)`);
        grad.addColorStop(1, `rgba(${rgb}, 0)`);
        octx.fillStyle = grad;
        octx.fillRect(0, 0, size, size);
      }
      spriteCache.set(rgb, off);
      return off;
    };

    const AURA_RADIUS = 185;
    const AURA_RADIUS_SQ = AURA_RADIUS * AURA_RADIUS;
    const LINK_DIST = 130;
    const LINK_DIST_SQ = LINK_DIST * LINK_DIST;
    const MAX_CURSOR_THREADS = 12;
    const RIPPLE_IGNORE_SELECTOR = 'a, button, aside, input, summary, [role="tab"]';

    for (const canvas of canvases) {
      const hero = canvas.closest(".hero-cinema, .section-cinema-hero") || canvas.parentElement;
      if (!hero) continue;
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;

      const isInner = canvas.classList.contains("hero-atmosphere--inner");
      const theme =
        canvas.getAttribute("data-atmosphere-theme") ||
        (document.body.getAttribute("data-theme") === "singer" ? "gold" : "crimson");
      const isGold = theme === "gold";
      const PARTICLE_COUNT = isGold ? 42 : isInner ? 32 : 52;

      const particles = Array.from({ length: PARTICLE_COUNT }, (_, idx) => {
        const isAccent = isGold ? idx % 3 !== 0 : idx % 3 === 1;
        let color;
        if (isGold) {
          color =
            idx % 5 === 0
              ? "255, 244, 214"
              : isAccent
                ? "242, 214, 153"
                : "216, 180, 110";
        } else {
          color = isAccent
            ? idx % 6 === 1
              ? "232, 72, 104"
              : "196, 48, 79"
            : "244, 242, 237";
        }
        const r = isAccent ? 1.2 + Math.random() * 1.3 : 0.85 + Math.random() * 1.25;
        return {
          x: Math.random(),
          y: Math.random(),
          r,
          haloR: r * (2.6 + Math.random() * 1.5),
          vy: 0.18 + Math.random() * 0.36,
          vx: (Math.random() - 0.5) * 0.14,
          phase: Math.random() * Math.PI * 2,
          depth: 0.35 + Math.random() * 0.75,
          alpha: isAccent ? 0.28 + Math.random() * 0.32 : 0.18 + Math.random() * 0.28,
          isAccent,
          color,
          sprite: getMoteSprite(color),
          _dx: 0,
          _dy: 0,
        };
      });

      const ripples = [];
      let width = 0;
      let height = 0;
      let cachedLeft = 0;
      let cachedDocTop = 0;
      let dpr = 1;
      let inView = true;
      let rafId = 0;
      let lastTime = 0;
      let targetPx = 0;
      let targetPy = 0;
      let currentPx = 0;
      let currentPy = 0;
      let mouseX = 0;
      let mouseY = 0;
      let pointerInside = false;

      const resize = () => {
        const rect = hero.getBoundingClientRect();
        const nextW = hero.clientWidth || Math.round(rect.width);
        const nextH = hero.clientHeight || Math.round(rect.height);
        cachedLeft = rect.left;
        cachedDocTop = rect.top + window.scrollY;
        if (nextW <= 0 || nextH <= 0) return;
        const nextDpr = Math.min(window.devicePixelRatio || 1, 1.5);
        if (nextW === width && nextH === height && nextDpr === dpr) return;
        const isInitial = width === 0;
        const prevW = width || nextW;
        const prevH = height || nextH;
        width = nextW;
        height = nextH;
        dpr = nextDpr;
        canvas.width = Math.max(1, Math.round(width * dpr));
        canvas.height = Math.max(1, Math.round(height * dpr));
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        for (const p of particles) {
          if (isInitial) {
            p.x *= width;
            p.y *= height;
          } else {
            p.x = (p.x / prevW) * width;
            p.y = (p.y / prevH) * height;
          }
        }
      };

      const shouldRun = () =>
        inView && !document.hidden && !reducedMotionQuery.matches && width > 0 && height > 0;

      const stopLoop = (clear = false) => {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        if (clear) {
          ripples.length = 0;
          pointerInside = false;
          if (width > 0 && height > 0) {
            ctx.clearRect(0, 0, width, height);
          }
        }
      };

      const drawFrame = (now) => {
        rafId = 0;
        if (!shouldRun()) {
          stopLoop(reducedMotionQuery.matches || document.hidden);
          return;
        }

        const dt = lastTime ? Math.min(33, Math.max(8, now - lastTime)) : 16.667;
        lastTime = now;
        const dtScale = dt / 16.667;

        currentPx += (targetPx - currentPx) * 0.07;
        currentPy += (targetPy - currentPy) * 0.07;

        ctx.clearRect(0, 0, width, height);

        const activeRipples = [];
        for (let i = ripples.length - 1; i >= 0; i -= 1) {
          const rip = ripples[i];
          const t = (now - rip.start) / rip.duration;
          if (t >= 1) {
            ripples.splice(i, 1);
            continue;
          }
          const clampedT = Math.max(0, t);
          const eased = 1 - Math.pow(1 - clampedT, 3);
          const radius = 12 + (240 - 12) * eased;
          activeRipples.push({
            x: rip.x,
            y: rip.y,
            radius,
            alpha: 0.45 * (1 - clampedT),
            strength: (1 - clampedT) * 1.15 * dtScale,
            angle: rip.angle,
          });
        }

        const nearCursor = [];
        const checkCursorAura = pointerInside && hoverFineQuery.matches;

        for (const p of particles) {
          p.y -= p.vy * dtScale;
          p.x += (p.vx + Math.sin(now * 0.00075 + p.phase) * 0.11) * dtScale;

          for (let i = 0; i < activeRipples.length; i += 1) {
            const rip = activeRipples[i];
            const dx = p.x - rip.x;
            const dy = p.y - rip.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 1 && Math.abs(dist - rip.radius) < 26) {
              p.x += (dx / dist) * rip.strength;
              p.y += (dy / dist) * rip.strength;
            }
          }

          if (p.y < -8) {
            p.y = height + 8;
            p.x = Math.random() * width;
          }
          if (p.x < -10) p.x = width + 10;
          else if (p.x > width + 10) p.x = -10;

          const drawX = p.x + currentPx * p.depth * 18;
          const drawY = p.y + currentPy * p.depth * 12;
          p._dx = drawX;
          p._dy = drawY;

          if (checkCursorAura) {
            const cdx = drawX - mouseX;
            const cdy = drawY - mouseY;
            const d2 = cdx * cdx + cdy * cdy;
            if (d2 <= AURA_RADIUS_SQ) {
              nearCursor.push({ p, dist: Math.sqrt(d2) });
            }
          }

          const twinkle = 0.78 + 0.22 * Math.sin(now * 0.0018 + p.phase);
          const effectiveAlpha = p.alpha * twinkle;

          ctx.globalAlpha = Math.min(1, effectiveAlpha * 0.85);
          ctx.drawImage(
            p.sprite,
            drawX - p.haloR,
            drawY - p.haloR,
            p.haloR * 2,
            p.haloR * 2,
          );

          const angle = p.phase * 0.4 + Math.sin(now * 0.0009 + p.phase) * 0.35;
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          const rx = p.r * 0.85;
          const ry = p.r * 2.15;

          ctx.globalAlpha = Math.min(1, effectiveAlpha * 1.15);
          ctx.beginPath();
          ctx.moveTo(drawX + sin * ry, drawY - cos * ry);
          ctx.lineTo(drawX + cos * rx, drawY + sin * rx);
          ctx.lineTo(drawX - sin * ry, drawY + cos * ry);
          ctx.lineTo(drawX - cos * rx, drawY - sin * rx);
          ctx.closePath();
          ctx.fillStyle = `rgb(${p.color})`;
          ctx.fill();
        }

        if (checkCursorAura && nearCursor.length) {
          ctx.lineWidth = 0.65;
          for (let i = 0; i < nearCursor.length; i += 1) {
            const a = nearCursor[i];
            for (let j = i + 1; j < nearCursor.length; j += 1) {
              const b = nearCursor[j];
              const dx = a.p._dx - b.p._dx;
              const dy = a.p._dy - b.p._dy;
              const d2 = dx * dx + dy * dy;
              if (d2 > LINK_DIST_SQ) continue;
              const dist = Math.sqrt(d2);
              const edgeFade = (1 - dist / LINK_DIST) * (1 - Math.max(a.dist, b.dist) / AURA_RADIUS);
              const lineAlpha = edgeFade * 0.38;
              if (lineAlpha <= 0.01) continue;
              ctx.globalAlpha = lineAlpha;
              ctx.strokeStyle = isGold
                ? "rgb(216, 180, 110)"
                : a.p.isAccent || b.p.isAccent
                  ? "rgb(196, 48, 79)"
                  : "rgb(244, 242, 237)";
              ctx.beginPath();
              ctx.moveTo(a.p._dx, a.p._dy);
              ctx.lineTo(b.p._dx, b.p._dy);
              ctx.stroke();
            }
          }

          nearCursor.sort((a, b) => a.dist - b.dist);
          const threadCount = Math.min(MAX_CURSOR_THREADS, nearCursor.length);
          for (let i = 0; i < threadCount; i += 1) {
            const item = nearCursor[i];
            const lineAlpha = (1 - item.dist / AURA_RADIUS) * 0.42;
            if (lineAlpha <= 0.01) continue;
            ctx.globalAlpha = lineAlpha;
            ctx.strokeStyle = isGold
              ? "rgb(242, 214, 153)"
              : item.p.isAccent
                ? "rgb(232, 72, 104)"
                : "rgb(244, 242, 237)";
            ctx.beginPath();
            ctx.moveTo(mouseX, mouseY);
            ctx.lineTo(item.p._dx, item.p._dy);
            ctx.stroke();
          }
        }

        if (activeRipples.length) {
          ctx.lineWidth = 1.1;
          for (let i = 0; i < activeRipples.length; i += 1) {
            const rip = activeRipples[i];
            ctx.globalAlpha = rip.alpha;
            ctx.strokeStyle = isGold ? "rgb(242, 214, 153)" : "rgb(232, 72, 104)";
            ctx.beginPath();
            for (let k = 0; k < 8; k += 1) {
              const theta = rip.angle + (k * Math.PI) / 4;
              const vx = rip.x + Math.cos(theta) * rip.radius;
              const vy = rip.y + Math.sin(theta) * rip.radius;
              if (k === 0) ctx.moveTo(vx, vy);
              else ctx.lineTo(vx, vy);
            }
            ctx.closePath();
            ctx.stroke();

            const innerR = rip.radius * 0.68;
            ctx.globalAlpha = rip.alpha * 0.65;
            ctx.strokeStyle = isGold ? "rgb(255, 244, 214)" : "rgb(244, 242, 237)";
            ctx.beginPath();
            for (let k = 0; k < 4; k += 1) {
              const theta = rip.angle + Math.PI / 4 + (k * Math.PI) / 2;
              const vx = rip.x + Math.cos(theta) * innerR;
              const vy = rip.y + Math.sin(theta) * innerR;
              if (k === 0) ctx.moveTo(vx, vy);
              else ctx.lineTo(vx, vy);
            }
            ctx.closePath();
            ctx.stroke();
          }
        }

        ctx.globalAlpha = 1;
        rafId = requestAnimationFrame(drawFrame);
      };

      const syncState = () => {
        if (shouldRun()) {
          if (!rafId) {
            lastTime = 0;
            rafId = requestAnimationFrame(drawFrame);
          }
        } else {
          stopLoop(reducedMotionQuery.matches || document.hidden);
        }
      };

      resize();

      if ("ResizeObserver" in window) {
        const ro = new ResizeObserver(() => {
          resize();
          syncState();
        });
        ro.observe(hero);
      } else {
        window.addEventListener(
          "resize",
          () => {
            resize();
            syncState();
          },
          { passive: true },
        );
      }

      if ("IntersectionObserver" in window) {
        const io = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (entry.target === hero) {
                inView = entry.isIntersecting;
                syncState();
              }
            }
          },
          { threshold: 0.01 },
        );
        io.observe(hero);
      }

      hero.addEventListener(
        "pointermove",
        (event) => {
          if (!hoverFineQuery.matches || reducedMotionQuery.matches || event.pointerType === "touch") {
            return;
          }
          if (width <= 0 || height <= 0) return;
          mouseX = event.clientX - cachedLeft;
          mouseY = event.clientY + window.scrollY - cachedDocTop;
          pointerInside = true;
          targetPx = Math.max(-1, Math.min(1, (mouseX / width - 0.5) * 2));
          targetPy = Math.max(-1, Math.min(1, (mouseY / height - 0.5) * 2));
        },
        { passive: true },
      );

      hero.addEventListener(
        "pointerdown",
        (event) => {
          if (reducedMotionQuery.matches || document.hidden || !inView) return;
          if (event.pointerType === "mouse" && event.button !== 0) return;
          if (event.target instanceof Element && event.target.closest(RIPPLE_IGNORE_SELECTOR)) {
            return;
          }
          if (width <= 0 || height <= 0) return;
          const rx = event.clientX - cachedLeft;
          const ry = event.clientY + window.scrollY - cachedDocTop;
          if (ripples.length >= 5) ripples.shift();
          ripples.push({
            x: rx,
            y: ry,
            start: performance.now(),
            duration: 720,
            angle: Math.random() * (Math.PI * 0.25),
          });
        },
        { passive: true },
      );

      const leaveHero = () => {
        pointerInside = false;
        targetPx = 0;
        targetPy = 0;
      };

      hero.addEventListener("pointerleave", leaveHero, { passive: true });
      hero.addEventListener("pointercancel", leaveHero, { passive: true });

      document.addEventListener("visibilitychange", syncState);
      reducedMotionQuery.addEventListener("change", syncState);
      hoverFineQuery.addEventListener("change", () => {
        if (!hoverFineQuery.matches) {
          pointerInside = false;
          targetPx = 0;
          targetPy = 0;
        }
      });

      syncState();
    }
  }

  /* ------------------------------------------------------------------------
     0b. Hero 2.5D Mouse Parallax (--px / --py, zero RAF layout reads)
     ------------------------------------------------------------------------ */
  function initHeroMouseParallax() {
    const heroes = Array.from(document.querySelectorAll(".hero-cinema, .section-cinema-hero"));
    if (!heroes.length) return;

    const LERP = 0.085;
    const EPSILON = 0.001;
    const resetters = [];

    for (const hero of heroes) {
      let cachedLeft = 0;
      let cachedDocTop = 0;
      let cachedW = 1;
      let cachedH = 1;
      let targetX = 0;
      let targetY = 0;
      let currentX = 0;
      let currentY = 0;
      let rafId = 0;
      let lastPx = "";
      let lastPy = "";

      const measure = () => {
        const rect = hero.getBoundingClientRect();
        cachedLeft = rect.left;
        cachedDocTop = rect.top + window.scrollY;
        cachedW = Math.max(1, rect.width);
        cachedH = Math.max(1, rect.height);
      };

      const write = (x, y) => {
        const fx = x === 0 ? "0" : x.toFixed(4);
        const fy = y === 0 ? "0" : y.toFixed(4);
        if (fx !== lastPx) {
          hero.style.setProperty("--px", fx);
          lastPx = fx;
        }
        if (fy !== lastPy) {
          hero.style.setProperty("--py", fy);
          lastPy = fy;
        }
      };

      const reset = () => {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        targetX = 0;
        targetY = 0;
        currentX = 0;
        currentY = 0;
        write(0, 0);
      };

      const tick = () => {
        rafId = 0;
        if (!hoverFineQuery.matches || reducedMotionQuery.matches || document.hidden) {
          reset();
          return;
        }

        currentX += (targetX - currentX) * LERP;
        currentY += (targetY - currentY) * LERP;

        const settled =
          Math.abs(targetX - currentX) < EPSILON && Math.abs(targetY - currentY) < EPSILON;

        if (settled) {
          currentX = targetX;
          currentY = targetY;
          write(currentX, currentY);
          return;
        }

        write(currentX, currentY);
        rafId = requestAnimationFrame(tick);
      };

      const scheduleTick = () => {
        if (!rafId) rafId = requestAnimationFrame(tick);
      };

      measure();
      if ("ResizeObserver" in window) {
        const ro = new ResizeObserver(measure);
        ro.observe(hero);
      } else {
        window.addEventListener("resize", measure, { passive: true });
      }

      hero.addEventListener(
        "pointermove",
        (event) => {
          if (!hoverFineQuery.matches || reducedMotionQuery.matches || event.pointerType === "touch") {
            return;
          }
          targetX = Math.max(-1, Math.min(1, ((event.clientX - cachedLeft) / cachedW - 0.5) * 2));
          targetY = Math.max(
            -1,
            Math.min(1, ((event.clientY + window.scrollY - cachedDocTop) / cachedH - 0.5) * 2),
          );
          scheduleTick();
        },
        { passive: true },
      );

      const springBack = () => {
        targetX = 0;
        targetY = 0;
        if (!hoverFineQuery.matches || reducedMotionQuery.matches) {
          reset();
          return;
        }
        if (Math.abs(currentX) >= EPSILON || Math.abs(currentY) >= EPSILON) {
          scheduleTick();
        } else {
          reset();
        }
      };

      hero.addEventListener("pointerleave", springBack, { passive: true });
      hero.addEventListener("pointercancel", springBack, { passive: true });
      resetters.push(reset);
    }

    const resetAll = () => {
      for (const reset of resetters) reset();
    };

    const handleCapabilityChange = () => {
      if (!hoverFineQuery.matches || reducedMotionQuery.matches) {
        resetAll();
      }
    };

    reducedMotionQuery.addEventListener("change", handleCapabilityChange);
    hoverFineQuery.addEventListener("change", handleCapabilityChange);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) resetAll();
    });
  }

  /* ------------------------------------------------------------------------
     0c. Desktop Precision Cursor Halo (.cursor-halo, fine-pointer only)
     ------------------------------------------------------------------------ */
  function initCursorHalo() {
    if (!hoverFineQuery.matches || reducedMotionQuery.matches) return;
    if (document.querySelector(".cursor-halo")) return;

    const halo = document.createElement("div");
    halo.className = "cursor-halo";
    halo.setAttribute("aria-hidden", "true");
    halo.style.transform = "translate3d(-100px, -100px, 0)";
    document.body.append(halo);

    const INTERACTIVE_SELECTOR =
      'a, button, [role="tab"], [data-magnetic], .curtain-panel';
    const LERP = 0.24;
    const EPSILON = 0.2;

    let hasPointer = false;
    let targetX = -100;
    let targetY = -100;
    let curX = -100;
    let curY = -100;
    let rafId = 0;

    const isEligible = () =>
      hoverFineQuery.matches && !reducedMotionQuery.matches && !document.hidden;

    const hideHalo = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      halo.classList.remove("is-visible", "is-hovering", "is-pressed");
      hasPointer = false;
    };

    const tick = () => {
      rafId = 0;
      if (!isEligible() || !hasPointer) {
        hideHalo();
        return;
      }

      curX += (targetX - curX) * LERP;
      curY += (targetY - curY) * LERP;

      const settled = Math.abs(targetX - curX) < EPSILON && Math.abs(targetY - curY) < EPSILON;
      if (settled) {
        curX = targetX;
        curY = targetY;
      }

      halo.style.transform = `translate3d(${curX.toFixed(2)}px, ${curY.toFixed(2)}px, 0)`;

      if (!settled) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const scheduleTick = () => {
      if (!rafId) rafId = requestAnimationFrame(tick);
    };

    document.addEventListener(
      "pointermove",
      (event) => {
        if (!isEligible() || event.pointerType === "touch") return;
        targetX = event.clientX;
        targetY = event.clientY;
        if (!hasPointer) {
          hasPointer = true;
          curX = targetX;
          curY = targetY;
          halo.style.transform = `translate3d(${curX.toFixed(2)}px, ${curY.toFixed(2)}px, 0)`;
        }
        halo.classList.add("is-visible");
        const targetEl = event.target instanceof Element ? event.target : null;
        const interactive = targetEl ? targetEl.closest(INTERACTIVE_SELECTOR) : null;
        halo.classList.toggle("is-hovering", Boolean(interactive));
        scheduleTick();
      },
      { passive: true },
    );

    document.addEventListener(
      "pointerdown",
      (event) => {
        if (!isEligible() || event.pointerType === "touch") return;
        halo.classList.add("is-pressed");
      },
      { passive: true },
    );

    const releasePress = () => {
      halo.classList.remove("is-pressed");
    };

    document.addEventListener("pointerup", releasePress, { passive: true });
    document.addEventListener("pointercancel", releasePress, { passive: true });
    document.documentElement.addEventListener("pointerleave", hideHalo, { passive: true });
    window.addEventListener("blur", hideHalo);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) hideHalo();
    });
    reducedMotionQuery.addEventListener("change", () => {
      if (reducedMotionQuery.matches) hideHalo();
    });
    hoverFineQuery.addEventListener("change", () => {
      if (!hoverFineQuery.matches) hideHalo();
    });
  }

  /* ------------------------------------------------------------------------
     0d. Tactile Button Click Ripples (.btn-ripple)
     ------------------------------------------------------------------------ */
  function initButtonRipples() {
    const RIPPLE_SELECTOR = ".btn-primary, .btn-gold, .btn-outline, .btn-gold--outline";

    document.addEventListener(
      "pointerdown",
      (event) => {
        if (reducedMotionQuery.matches) return;
        if (event.pointerType === "mouse" && event.button !== 0) return;
        const target = event.target instanceof Element ? event.target.closest(RIPPLE_SELECTOR) : null;
        if (!target) return;

        const rect = target.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const x = event.clientX ? event.clientX - rect.left : rect.width * 0.5;
        const y = event.clientY ? event.clientY - rect.top : rect.height * 0.5;

        const ripple = document.createElement("span");
        ripple.className = "btn-ripple";
        ripple.setAttribute("aria-hidden", "true");
        ripple.style.left = `${x.toFixed(1)}px`;
        ripple.style.top = `${y.toFixed(1)}px`;
        target.append(ripple);

        let removed = false;
        const cleanup = () => {
          if (removed) return;
          removed = true;
          clearTimeout(timer);
          ripple.remove();
        };
        const timer = setTimeout(cleanup, 700);
        ripple.addEventListener("animationend", cleanup, { once: true });
        ripple.addEventListener("animationcancel", cleanup, { once: true });
      },
      { passive: true },
    );
  }

  /* ------------------------------------------------------------------------
     1. Sticky Header, Scroll Progress, Hero Depth, KeyArt Aperture & Roman Parallax
     ------------------------------------------------------------------------ */
  function initHeaderAndScrollCinema() {
    const header = document.getElementById("site-header");
    const progressEl = document.querySelector(".scroll-progress");
    const heroEl = document.querySelector("[data-scroll-hero]");
    const apertures = Array.from(document.querySelectorAll("[data-scroll-aperture]"));
    const romans = Array.from(document.querySelectorAll("[data-parallax-roman]"));
    const supportsNativeScrollTimeline =
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("animation-timeline", "scroll(root)");

    let ticking = false;
    let heroRange = 1;
    let lastHeroP = "";
    const lastApertureP = new WeakMap();
    const lastRomanP = new WeakMap();

    const measureHeroRange = () => {
      if (!heroEl) return;
      const vh = Math.max(1, window.innerHeight);
      heroRange = Math.max(1, heroEl.offsetHeight * 0.9 || vh * 0.9);
    };

    const setHeroProgress = (value) => {
      if (!heroEl) return;
      const formatted = value.toFixed(4);
      if (formatted === lastHeroP) return;
      heroEl.style.setProperty("--hero-p", formatted);
      lastHeroP = formatted;
    };

    const setApertureProgress = (el, value) => {
      const formatted = value.toFixed(4);
      if (lastApertureP.get(el) === formatted) return;
      el.style.setProperty("--aperture-p", formatted);
      lastApertureP.set(el, formatted);
    };

    const setRomanProgress = (el, value) => {
      const formatted = value.toFixed(4);
      if (lastRomanP.get(el) === formatted) return;
      el.style.setProperty("--parallax-p", formatted);
      lastRomanP.set(el, formatted);
    };

    const sync = () => {
      ticking = false;
      const reduced = reducedMotionQuery.matches;

      // Read phase: gather all layout/DOM measurements before any writes
      const scrollY = window.scrollY;
      const vh = Math.max(1, window.innerHeight);
      const needsScrollProgress = Boolean(progressEl) && (!supportsNativeScrollTimeline || reduced);
      const maxScroll = needsScrollProgress
        ? Math.max(1, document.documentElement.scrollHeight - vh)
        : 0;
      const hasInlineProgress =
        Boolean(progressEl) &&
        !needsScrollProgress &&
        Boolean(progressEl.style.getPropertyValue("--scroll-progress"));
      const apertureTops =
        !reduced && apertures.length
          ? apertures.map((el) => el.getBoundingClientRect().top)
          : null;
      const romanRects =
        !reduced && romans.length
          ? romans.map((el) => el.getBoundingClientRect())
          : null;

      // Write phase: apply all class/style updates together
      if (header) {
        header.classList.toggle("is-scrolled", scrollY > 24);
      }

      if (progressEl) {
        if (needsScrollProgress) {
          progressEl.style.setProperty("--scroll-progress", clamp01(scrollY / maxScroll).toFixed(4));
        } else if (hasInlineProgress) {
          progressEl.style.removeProperty("--scroll-progress");
        }
      }

      if (heroEl) {
        setHeroProgress(reduced ? 0 : clamp01(scrollY / heroRange));
      }

      if (apertures.length) {
        if (reduced) {
          for (const el of apertures) {
            setApertureProgress(el, 1);
          }
        } else {
          const apertureDenominator = Math.max(1, vh * 0.78);
          for (let i = 0; i < apertures.length; i += 1) {
            const progress = clamp01((vh - apertureTops[i]) / apertureDenominator);
            setApertureProgress(apertures[i], progress);
          }
        }
      }

      if (romans.length) {
        if (reduced) {
          for (const el of romans) {
            setRomanProgress(el, 0);
          }
        } else {
          const halfVh = Math.max(1, vh * 0.5);
          for (let i = 0; i < romans.length; i += 1) {
            const rect = romanRects[i];
            if (rect.height <= 0) continue;
            const center = rect.top + rect.height * 0.5;
            const progress = Math.max(-1, Math.min(1, (center - halfVh) / halfVh));
            setRomanProgress(romans[i], progress);
          }
        }
      }
    };

    const requestSync = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(sync);
    };

    const handleResize = () => {
      measureHeroRange();
      requestSync();
    };

    measureHeroRange();
    sync();
    window.addEventListener("scroll", requestSync, { passive: true });
    window.addEventListener("resize", handleResize, { passive: true });
    window.addEventListener("sequence:changed", requestSync);
    reducedMotionQuery.addEventListener("change", requestSync);
  }

  /* ------------------------------------------------------------------------
     1c. Obsidian Glyph Cipher Decode ([data-cipher])
     ------------------------------------------------------------------------ */
  function initCipherDecode() {
    const targets = Array.from(document.querySelectorAll("[data-cipher]"));
    if (!targets.length) return;

    const GLYPHS = "◈◇✦✧❖※—";
    const DURATION = 300;
    const PRESERVE_RE = /[\s·「」—/:：、（）()-]/;
    const activeRuns = new WeakMap();

    for (const el of targets) {
      const original = el.dataset.cipherText || el.textContent || "";
      if (!original) continue;
      el.dataset.cipherText = original;
      el.setAttribute("aria-label", original);
    }

    const cancelCipher = (el, restore = true) => {
      const rafId = activeRuns.get(el);
      if (rafId) {
        cancelAnimationFrame(rafId);
        activeRuns.delete(el);
      }
      el.classList.remove("is-decoding");
      if (restore && el.dataset.cipherText !== undefined) {
        el.textContent = el.dataset.cipherText;
      }
    };

    const runCipher = (el) => {
      const original = el.dataset.cipherText || el.textContent || "";
      if (!original) return;
      cancelCipher(el, false);
      if (reducedMotionQuery.matches || document.hidden) {
        el.textContent = original;
        el.classList.remove("is-decoding");
        return;
      }

      const chars = Array.from(original);
      const start = performance.now();
      el.classList.add("is-decoding");

      const step = (now) => {
        if (reducedMotionQuery.matches || document.hidden) {
          cancelCipher(el, true);
          return;
        }
        const progress = clamp01((now - start) / DURATION);
        const resolvedCount = Math.floor(progress * chars.length);
        const tickBucket = Math.floor(now / 36);
        let out = "";
        for (let i = 0; i < chars.length; i += 1) {
          const ch = chars[i];
          if (i < resolvedCount || PRESERVE_RE.test(ch)) {
            out += ch;
          } else {
            out += GLYPHS[(i * 3 + tickBucket) % GLYPHS.length];
          }
        }
        el.textContent = out;

        if (progress < 1) {
          activeRuns.set(el, requestAnimationFrame(step));
        } else {
          cancelCipher(el, true);
        }
      };

      activeRuns.set(el, requestAnimationFrame(step));
    };

    const headingTargets = targets.filter((el) => !el.closest(".grimoire-panel"));
    if (headingTargets.length && "IntersectionObserver" in window) {
      let hasScrolled = false;
      const initialScrollY = window.scrollY;
      const onScroll = () => {
        if (!hasScrolled && Math.abs(window.scrollY - initialScrollY) > 12) {
          hasScrolled = true;
          window.removeEventListener("scroll", onScroll);
        }
      };
      window.addEventListener("scroll", onScroll, { passive: true });

      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const el = entry.target;
            observer.unobserve(el);
            if (hasScrolled && !reducedMotionQuery.matches) {
              runCipher(el);
            }
          }
        },
        { threshold: 0.18 },
      );

      for (const el of headingTargets) observer.observe(el);
    }

    window.addEventListener("sequence:changed", (event) => {
      const stage = event.detail?.stage;
      const activeCiphers = (stage || document).querySelectorAll(
        ".grimoire-panel:not([hidden]) [data-cipher]",
      );
      for (const el of activeCiphers) {
        runCipher(el);
      }
    });

    const restoreAll = () => {
      for (const el of targets) cancelCipher(el, true);
    };

    reducedMotionQuery.addEventListener("change", () => {
      if (reducedMotionQuery.matches) restoreAll();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) restoreAll();
    });
  }

  /* ------------------------------------------------------------------------
     1d. 3D Surface Tilt ([data-tilt], fine-pointer only)
     ------------------------------------------------------------------------ */
  function initSurfaceTilt() {
    const targets = Array.from(document.querySelectorAll("[data-tilt]"));
    if (!targets.length) return;

    const MAX_DEG = 5;
    const LERP = 0.14;
    const EPSILON = 0.02;
    const resetters = [];

    const isEligible = () =>
      hoverFineQuery.matches && !reducedMotionQuery.matches && !document.hidden;

    for (const el of targets) {
      let cachedLeft = 0;
      let cachedDocTop = 0;
      let cachedW = 1;
      let cachedH = 1;
      let targetRx = 0;
      let targetRy = 0;
      let curRx = 0;
      let curRy = 0;
      let rafId = 0;
      let lastRx = "";
      let lastRy = "";

      const measure = () => {
        const rect = el.getBoundingClientRect();
        cachedLeft = rect.left;
        cachedDocTop = rect.top + window.scrollY;
        cachedW = Math.max(1, rect.width);
        cachedH = Math.max(1, rect.height);
      };

      const write = (rx, ry) => {
        const fx = rx === 0 ? "0deg" : `${rx.toFixed(2)}deg`;
        const fy = ry === 0 ? "0deg" : `${ry.toFixed(2)}deg`;
        if (fx !== lastRx) {
          el.style.setProperty("--rx", fx);
          lastRx = fx;
        }
        if (fy !== lastRy) {
          el.style.setProperty("--ry", fy);
          lastRy = fy;
        }
      };

      const reset = () => {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        targetRx = 0;
        targetRy = 0;
        curRx = 0;
        curRy = 0;
        write(0, 0);
      };

      const tick = () => {
        rafId = 0;
        if (!isEligible()) {
          reset();
          return;
        }

        curRx += (targetRx - curRx) * LERP;
        curRy += (targetRy - curRy) * LERP;

        const settled =
          Math.abs(targetRx - curRx) < EPSILON && Math.abs(targetRy - curRy) < EPSILON;

        if (settled) {
          curRx = targetRx;
          curRy = targetRy;
          write(curRx, curRy);
          return;
        }

        write(curRx, curRy);
        rafId = requestAnimationFrame(tick);
      };

      const scheduleTick = () => {
        if (!rafId) rafId = requestAnimationFrame(tick);
      };

      measure();
      if ("ResizeObserver" in window) {
        const ro = new ResizeObserver(measure);
        ro.observe(el);
      } else {
        window.addEventListener("resize", measure, { passive: true });
      }

      el.addEventListener(
        "pointerenter",
        (event) => {
          if (!isEligible() || event.pointerType === "touch") return;
          measure();
        },
        { passive: true },
      );

      el.addEventListener(
        "pointermove",
        (event) => {
          if (!isEligible() || event.pointerType === "touch") return;
          const nx = Math.max(-1, Math.min(1, ((event.clientX - cachedLeft) / cachedW - 0.5) * 2));
          const ny = Math.max(
            -1,
            Math.min(1, ((event.clientY + window.scrollY - cachedDocTop) / cachedH - 0.5) * 2),
          );
          targetRx = -ny * MAX_DEG;
          targetRy = nx * MAX_DEG;
          scheduleTick();
        },
        { passive: true },
      );

      const springBack = () => {
        targetRx = 0;
        targetRy = 0;
        if (!isEligible()) {
          reset();
          return;
        }
        if (Math.abs(curRx) >= EPSILON || Math.abs(curRy) >= EPSILON) {
          scheduleTick();
        } else {
          reset();
        }
      };

      el.addEventListener("pointerleave", springBack, { passive: true });
      el.addEventListener("pointercancel", springBack, { passive: true });
      resetters.push(reset);
    }

    const resetAll = () => {
      for (const reset of resetters) reset();
    };

    const handleCapabilityChange = () => {
      if (!hoverFineQuery.matches || reducedMotionQuery.matches) {
        resetAll();
      }
    };

    reducedMotionQuery.addEventListener("change", handleCapabilityChange);
    hoverFineQuery.addEventListener("change", handleCapabilityChange);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) resetAll();
    });
  }

  /* ------------------------------------------------------------------------
     2. Hero Primary CTA Damped Spring Magnetic Response ([data-magnetic])
     ------------------------------------------------------------------------ */
  function initHeroMagneticPrimary() {
    const targets = Array.from(document.querySelectorAll("[data-magnetic]"));
    if (!targets.length) return;

    const MAX_X = 9;
    const MAX_Y = 5;
    const LERP = 0.18;
    const EPSILON = 0.05;
    const controllers = [];

    for (const el of targets) {
      let targetX = 0;
      let targetY = 0;
      let currentX = 0;
      let currentY = 0;
      let rafId = 0;

      const write = (x, y) => {
        el.style.setProperty("--mag-x", x === 0 ? "0px" : `${x.toFixed(2)}px`);
        el.style.setProperty("--mag-y", y === 0 ? "0px" : `${y.toFixed(2)}px`);
      };

      const reset = () => {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        targetX = 0;
        targetY = 0;
        currentX = 0;
        currentY = 0;
        write(0, 0);
      };

      const tick = () => {
        rafId = 0;
        if (!finePointerQuery.matches || reducedMotionQuery.matches) {
          reset();
          return;
        }

        currentX += (targetX - currentX) * LERP;
        currentY += (targetY - currentY) * LERP;

        const settled =
          Math.abs(targetX - currentX) < EPSILON && Math.abs(targetY - currentY) < EPSILON;

        if (settled) {
          currentX = targetX;
          currentY = targetY;
          write(currentX, currentY);
          return;
        }

        write(currentX, currentY);
        rafId = requestAnimationFrame(tick);
      };

      const scheduleTick = () => {
        if (!rafId) rafId = requestAnimationFrame(tick);
      };

      el.addEventListener(
        "pointermove",
        (event) => {
          if (!finePointerQuery.matches || reducedMotionQuery.matches || event.pointerType === "touch") {
            return;
          }
          const rect = el.getBoundingClientRect();
          if (rect.width < 2 || rect.height < 2) return;

          const nx = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
          const ny = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
          targetX = nx * MAX_X;
          targetY = ny * MAX_Y;
          scheduleTick();
        },
        { passive: true },
      );

      const springBack = () => {
        targetX = 0;
        targetY = 0;
        if (!finePointerQuery.matches || reducedMotionQuery.matches) {
          reset();
          return;
        }
        if (Math.abs(currentX) >= EPSILON || Math.abs(currentY) >= EPSILON) {
          scheduleTick();
        } else {
          reset();
        }
      };

      el.addEventListener("pointerleave", springBack, { passive: true });
      el.addEventListener("pointercancel", springBack, { passive: true });
      controllers.push(reset);
    }

    const resetAll = () => {
      for (const reset of controllers) reset();
    };

    const handleCapabilityChange = () => {
      if (!finePointerQuery.matches || reducedMotionQuery.matches) {
        resetAll();
      }
    };

    reducedMotionQuery.addEventListener("change", handleCapabilityChange);
    finePointerQuery.addEventListener("change", handleCapabilityChange);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) resetAll();
    });
  }

  /* ------------------------------------------------------------------------
     2b. Delegated Surface Pointer Sheen ([data-sheen])
     ------------------------------------------------------------------------ */
  function initSurfaceSheen() {
    if (!document.querySelector("[data-sheen]")) return;

    let rafId = 0;
    let pendingTarget = null;
    let pendingX = 0;
    let pendingY = 0;

    const cancelPending = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      pendingTarget = null;
    };

    const flush = () => {
      rafId = 0;
      const target = pendingTarget;
      pendingTarget = null;
      if (!target || !target.isConnected || !finePointerQuery.matches || reducedMotionQuery.matches) {
        return;
      }
      const rect = target.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const mx = Math.max(0, Math.min(rect.width, pendingX - rect.left));
      const my = Math.max(0, Math.min(rect.height, pendingY - rect.top));
      target.style.setProperty("--mx", `${mx.toFixed(1)}px`);
      target.style.setProperty("--my", `${my.toFixed(1)}px`);
    };

    document.addEventListener(
      "pointermove",
      (event) => {
        if (!finePointerQuery.matches || reducedMotionQuery.matches || event.pointerType === "touch") {
          return;
        }
        const target = event.target instanceof Element ? event.target.closest("[data-sheen]") : null;
        if (!target) return;
        pendingTarget = target;
        pendingX = event.clientX;
        pendingY = event.clientY;
        if (!rafId) rafId = requestAnimationFrame(flush);
      },
      { passive: true },
    );

    reducedMotionQuery.addEventListener("change", () => {
      if (reducedMotionQuery.matches) cancelPending();
    });
    finePointerQuery.addEventListener("change", () => {
      if (!finePointerQuery.matches) cancelPending();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) cancelPending();
    });
  }

  /* ------------------------------------------------------------------------
     2c. Scroll Choreography ([data-reveal], scroll-gated & auto-finalized)
     ------------------------------------------------------------------------ */
  function initScrollChoreography() {
    const targets = Array.from(document.querySelectorAll("[data-reveal]"));
    if (!targets.length) return;
    if (!("IntersectionObserver" in window)) return;

    let hasScrolled = false;
    const initialScrollY = window.scrollY;
    const revealTimers = new WeakMap();

    const finalize = (el) => {
      const rec = revealTimers.get(el);
      if (rec) {
        clearTimeout(rec.timer);
        el.removeEventListener("animationend", rec.onEnd);
        el.removeEventListener("animationcancel", rec.onEnd);
        revealTimers.delete(el);
      }
      if (el.getAttribute("data-reveal-state") === "entering") {
        el.setAttribute("data-reveal-state", "done");
      }
    };

    const enter = (el) => {
      const state = el.getAttribute("data-reveal-state");
      if (state === "entering" || state === "done") return;
      if (reducedMotionQuery.matches || !hasScrolled) {
        el.setAttribute("data-reveal-state", "done");
        return;
      }
      el.setAttribute("data-reveal-state", "entering");
      const onEnd = (event) => {
        if (event.target === el) finalize(el);
      };
      el.addEventListener("animationend", onEnd);
      el.addEventListener("animationcancel", onEnd);
      const timer = setTimeout(() => finalize(el), 900);
      revealTimers.set(el, { timer, onEnd });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target;
          observer.unobserve(el);
          enter(el);
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -4% 0px" },
    );

    const onScroll = () => {
      if (!hasScrolled && Math.abs(window.scrollY - initialScrollY) > 12) {
        hasScrolled = true;
        window.removeEventListener("scroll", onScroll);
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    for (const el of targets) observer.observe(el);

    reducedMotionQuery.addEventListener("change", () => {
      if (reducedMotionQuery.matches) {
        for (const el of targets) finalize(el);
      }
    });
  }

  /* ------------------------------------------------------------------------
     3. Interactive Sequence Grimoire Tabs (IX -> VIII -> VII)
     ------------------------------------------------------------------------ */
  function initSequenceTabs() {
    const stages = Array.from(document.querySelectorAll("[data-sequence-stage]"));
    if (!stages.length) return;

    for (const stage of stages) {
      const tabs = Array.from(stage.querySelectorAll("[data-sequence-tab]"));
      const panels = Array.from(stage.querySelectorAll("[data-sequence-panel]"));
      const slider = stage.querySelector("[data-tab-slider]");
      if (!tabs.length || tabs.length !== panels.length) continue;

      let activeIndex = Math.max(
        0,
        tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true"),
      );

      const syncSlider = () => {
        if (!slider) return;
        const activeTab = tabs[activeIndex];
        if (!activeTab) return;
        const width = activeTab.offsetWidth;
        const height = activeTab.offsetHeight;
        if (width <= 0 || height <= 0) return;
        slider.style.setProperty("--tab-x", `${activeTab.offsetLeft}px`);
        slider.style.setProperty("--tab-y", `${activeTab.offsetTop}px`);
        slider.style.setProperty("--tab-w", `${width}px`);
        slider.style.setProperty("--tab-h", `${height}px`);
      };

      const selectIndex = (nextIndex, focusTab = false) => {
        const changed = nextIndex !== activeIndex;
        activeIndex = nextIndex;

        tabs.forEach((tab, idx) => {
          const active = idx === nextIndex;
          tab.setAttribute("aria-selected", String(active));
          tab.setAttribute("tabindex", active ? "0" : "-1");
          if (active && focusTab) tab.focus();
        });

        panels.forEach((panel, idx) => {
          const active = idx === nextIndex;
          if (active) {
            panel.hidden = false;
            if (changed) triggerEnterClass(panel, "is-entering", 550);
            const video = panel.querySelector("video[data-autoplay-video]");
            if (video) video.dispatchEvent(new CustomEvent("showcase:activated"));
          } else {
            clearEnterClass(panel, "is-entering", null);
            const video = panel.querySelector("video[data-autoplay-video]");
            if (video && !video.paused) video.pause();
            panel.hidden = "until-found";
          }
        });

        syncSlider();
        if (changed) {
          window.dispatchEvent(new CustomEvent("sequence:changed", { detail: { stage } }));
        }
      };

      tabs.forEach((tab, idx) => {
        tab.addEventListener("click", () => selectIndex(idx, false));
        tab.addEventListener("keydown", (event) => {
          let targetIndex = null;
          if (event.key === "ArrowRight") targetIndex = (idx + 1) % tabs.length;
          else if (event.key === "ArrowLeft") targetIndex = (idx - 1 + tabs.length) % tabs.length;
          else if (event.key === "Home") targetIndex = 0;
          else if (event.key === "End") targetIndex = tabs.length - 1;

          if (targetIndex !== null) {
            event.preventDefault();
            selectIndex(targetIndex, true);
          }
        });
      });

      panels.forEach((panel, idx) => {
        panel.addEventListener("beforematch", () => selectIndex(idx, false));
      });

      syncSlider();
      requestAnimationFrame(syncSlider);

      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(syncSlider).catch(() => {});
      }

      if (slider) {
        const track = slider.parentElement;
        if (track && "ResizeObserver" in window) {
          const ro = new ResizeObserver(syncSlider);
          ro.observe(track);
          for (const tab of tabs) ro.observe(tab);
        }
        let resizeRaf = 0;
        window.addEventListener(
          "resize",
          () => {
            if (resizeRaf) return;
            resizeRaf = requestAnimationFrame(() => {
              resizeRaf = 0;
              syncSlider();
            });
          },
          { passive: true },
        );
      }
    }
  }

  /* ------------------------------------------------------------------------
     4. Dual Gameplay Clip Theater ([data-clip-theater])
     ------------------------------------------------------------------------ */
  function initClipTheater() {
    const theaters = Array.from(document.querySelectorAll("[data-clip-theater]"));
    if (!theaters.length) return;

    for (const theater of theaters) {
      const tabs = Array.from(theater.querySelectorAll("[data-clip-tab]"));
      const panels = Array.from(theater.querySelectorAll("[data-clip-panel]"));
      if (!tabs.length || tabs.length !== panels.length) continue;

      let activeIndex = Math.max(
        0,
        tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true"),
      );

      const selectClip = (nextIndex, focusTab = false) => {
        const changed = nextIndex !== activeIndex;
        activeIndex = nextIndex;

        tabs.forEach((tab, idx) => {
          const active = idx === nextIndex;
          tab.setAttribute("aria-selected", String(active));
          tab.setAttribute("tabindex", active ? "0" : "-1");
          if (active && focusTab) tab.focus();
        });

        panels.forEach((panel, idx) => {
          const active = idx === nextIndex;
          if (active) {
            panel.hidden = false;
            if (changed) triggerEnterClass(panel, "is-entering", 550);
            const video = panel.querySelector("video[data-autoplay-video]");
            if (video) {
              const rect = theater.getBoundingClientRect();
              const inViewport = rect.bottom > 0 && rect.top < window.innerHeight;
              if (inViewport) {
                video.dispatchEvent(new CustomEvent("showcase:activated"));
              }
            }
          } else {
            clearEnterClass(panel, "is-entering", null);
            const video = panel.querySelector("video[data-autoplay-video]");
            if (video && !video.paused) video.pause();
            panel.hidden = true;
          }
        });
      };

      tabs.forEach((tab, idx) => {
        tab.addEventListener("click", () => selectClip(idx, false));
        tab.addEventListener("keydown", (event) => {
          let targetIndex = null;
          if (event.key === "ArrowRight") targetIndex = (idx + 1) % tabs.length;
          else if (event.key === "ArrowLeft") targetIndex = (idx - 1 + tabs.length) % tabs.length;
          else if (event.key === "Home") targetIndex = 0;
          else if (event.key === "End") targetIndex = tabs.length - 1;

          if (targetIndex !== null) {
            event.preventDefault();
            selectClip(targetIndex, true);
          }
        });
      });
    }
  }

  /* ------------------------------------------------------------------------
     5. Three-Panel Accordion Curtain Portals ([data-curtain-group]) + 2.5D Parallax
     ------------------------------------------------------------------------ */
  function initCurtainPortals() {
    const groups = Array.from(document.querySelectorAll("[data-curtain-group]"));
    if (!groups.length) return;

    const LERP = 0.12;
    const EPSILON = 0.002;
    const resetters = [];

    const isParallaxEligible = () =>
      hoverFineQuery.matches && !reducedMotionQuery.matches && !document.hidden;

    for (const group of groups) {
      const items = Array.from(group.querySelectorAll("[data-curtain-item]"));
      if (!items.length) continue;

      const controllers = new Map();

      for (const item of items) {
        let cachedLeft = 0;
        let cachedDocTop = 0;
        let cachedW = 1;
        let cachedH = 1;
        let targetCx = 0;
        let targetCy = 0;
        let curCx = 0;
        let curCy = 0;
        let rafId = 0;
        let lastCx = "";
        let lastCy = "";

        const measure = () => {
          const rect = item.getBoundingClientRect();
          cachedLeft = rect.left;
          cachedDocTop = rect.top + window.scrollY;
          cachedW = Math.max(1, rect.width);
          cachedH = Math.max(1, rect.height);
        };

        const write = (x, y) => {
          const fx = x === 0 ? "0" : x.toFixed(4);
          const fy = y === 0 ? "0" : y.toFixed(4);
          if (fx !== lastCx) {
            item.style.setProperty("--cx", fx);
            lastCx = fx;
          }
          if (fy !== lastCy) {
            item.style.setProperty("--cy", fy);
            lastCy = fy;
          }
        };

        const reset = () => {
          if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
          }
          targetCx = 0;
          targetCy = 0;
          curCx = 0;
          curCy = 0;
          write(0, 0);
        };

        const tick = () => {
          rafId = 0;
          if (!isParallaxEligible()) {
            reset();
            return;
          }

          curCx += (targetCx - curCx) * LERP;
          curCy += (targetCy - curCy) * LERP;

          const settled =
            Math.abs(targetCx - curCx) < EPSILON && Math.abs(targetCy - curCy) < EPSILON;

          if (settled) {
            curCx = targetCx;
            curCy = targetCy;
            write(curCx, curCy);
            return;
          }

          write(curCx, curCy);
          rafId = requestAnimationFrame(tick);
        };

        const scheduleTick = () => {
          if (!rafId) rafId = requestAnimationFrame(tick);
        };

        const easeOut = () => {
          targetCx = 0;
          targetCy = 0;
          if (!isParallaxEligible()) {
            reset();
            return;
          }
          if (Math.abs(curCx) >= EPSILON || Math.abs(curCy) >= EPSILON) {
            scheduleTick();
          } else {
            reset();
          }
        };

        measure();
        if ("ResizeObserver" in window) {
          const ro = new ResizeObserver(measure);
          ro.observe(item);
        } else {
          window.addEventListener("resize", measure, { passive: true });
        }

        controllers.set(item, { measure, easeOut, reset });
        resetters.push(reset);

        item.addEventListener(
          "pointermove",
          (event) => {
            if (!isParallaxEligible() || event.pointerType === "touch") return;
            targetCx = Math.max(-1, Math.min(1, ((event.clientX - cachedLeft) / cachedW - 0.5) * 2));
            targetCy = Math.max(
              -1,
              Math.min(1, ((event.clientY + window.scrollY - cachedDocTop) / cachedH - 0.5) * 2),
            );
            scheduleTick();
          },
          { passive: true },
        );

        item.addEventListener("pointerleave", easeOut, { passive: true });
        item.addEventListener("pointercancel", easeOut, { passive: true });
      }

      const setActiveItem = (activeItem) => {
        if (!activeItem) {
          group.removeAttribute("data-has-active");
          for (const item of items) {
            item.removeAttribute("data-active");
            controllers.get(item)?.easeOut();
          }
          return;
        }
        group.setAttribute("data-has-active", "true");
        for (const item of items) {
          if (item === activeItem) {
            item.setAttribute("data-active", "true");
          } else {
            item.removeAttribute("data-active");
            controllers.get(item)?.easeOut();
          }
        }
      };

      for (const item of items) {
        item.addEventListener("pointerenter", (event) => {
          if (event.pointerType === "touch") return;
          controllers.get(item)?.measure();
          setActiveItem(item);
        });
        item.addEventListener("focusin", () => setActiveItem(item));
      }

      group.addEventListener("pointerleave", () => {
        if (!group.contains(document.activeElement)) {
          setActiveItem(null);
        }
      });

      group.addEventListener("focusout", () => {
        queueMicrotask(() => {
          if (!group.contains(document.activeElement)) {
            setActiveItem(null);
          }
        });
      });
    }

    const resetAll = () => {
      for (const reset of resetters) reset();
    };

    const handleCapabilityChange = () => {
      if (!hoverFineQuery.matches || reducedMotionQuery.matches) {
        resetAll();
      }
    };

    reducedMotionQuery.addEventListener("change", handleCapabilityChange);
    hoverFineQuery.addEventListener("change", handleCapabilityChange);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) resetAll();
    });
  }

  /* ------------------------------------------------------------------------
     6. Accessible Mobile Navigation Drawer (inert + Esc + focus return)
     ------------------------------------------------------------------------ */
  function initMobileDrawer() {
    const toggle = document.querySelector("[data-menu-toggle]");
    const drawer = document.getElementById("mobile-nav-drawer");
    const main = document.getElementById("main-content");
    const footer = document.getElementById("site-footer");
    if (!toggle || !drawer) return;

    const setOpen = (open, restoreFocus = false) => {
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "收起导航菜单" : "展开导航菜单");
      drawer.hidden = !open;
      if (main) main.inert = open;
      if (footer) footer.inert = open;
      if (open) {
        const firstLink = drawer.querySelector("a");
        if (firstLink) firstLink.focus();
      } else if (restoreFocus) {
        toggle.focus();
      }
    };

    toggle.addEventListener("click", () => {
      const isOpen = toggle.getAttribute("aria-expanded") === "true";
      setOpen(!isOpen, false);
    });

    drawer.addEventListener("click", (event) => {
      if (event.target instanceof Element && event.target.closest("a")) setOpen(false, false);
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") {
        setOpen(false, true);
      }
    });

    window.addEventListener(
      "resize",
      () => {
        if (window.innerWidth > 860 && toggle.getAttribute("aria-expanded") === "true") {
          setOpen(false, false);
        }
      },
      { passive: true },
    );
  }

  /* ------------------------------------------------------------------------
     7. Copy Controls ([data-copy-target] & commandfor) with Selection Recovery
     ------------------------------------------------------------------------ */
  let lastCopiedMsg = "";
  const copyTimers = new WeakMap();

  function selectTargetText(target) {
    if (!target) return;
    if (target.matches("input, textarea")) {
      target.focus({ preventScroll: true });
      target.select();
      return;
    }
    const selection = window.getSelection();
    if (!selection) return;
    try {
      const range = document.createRange();
      range.selectNodeContents(target);
      selection.removeAllRanges();
      selection.addRange(range);
    } catch {
      // Ignore selection restrictions
    }
  }

  function legacyCopy(text) {
    const previousFocus = document.activeElement;
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.cssText =
      "position:fixed;inset-block-start:0;inset-inline-start:0;opacity:0;pointer-events:none;";
    document.body.append(field);
    field.select();
    field.setSelectionRange(0, text.length);
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      field.remove();
      previousFocus?.focus?.({ preventScroll: true });
    }
  }

  async function writeClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        return legacyCopy(text);
      }
    }
    return legacyCopy(text);
  }

  function findCopyTip(button) {
    if (button.nextElementSibling && button.nextElementSibling.matches(".copy-tip")) {
      return button.nextElementSibling;
    }
    const control = button.closest(".copy-control");
    return control ? control.querySelector(".copy-tip") : null;
  }

  function reportCopy(button, ok) {
    const tip = findCopyTip(button);
    clearTimeout(copyTimers.get(button));
    button.removeAttribute("data-copied");
    button.removeAttribute("data-failed");

    let message = ok ? "已复制" : "剪贴板受限，已自动选中请 Ctrl+C / 长按复制";
    if (message === lastCopiedMsg) message += "\u00A0";
    lastCopiedMsg = message;

    if (tip) tip.textContent = "";
    void button.offsetWidth;
    button.setAttribute(ok ? "data-copied" : "data-failed", "");

    if (tip) {
      requestAnimationFrame(() => {
        tip.textContent = message;
      });
    }

    copyTimers.set(
      button,
      setTimeout(
        () => {
          button.removeAttribute("data-copied");
          button.removeAttribute("data-failed");
          if (tip) tip.textContent = "";
        },
        ok ? 2200 : 4200,
      ),
    );
  }

  async function copyFromTarget(button, target) {
    const text = target.matches("input, textarea")
      ? target.value
      : (target.innerText || target.textContent || "").trim();
    if (!text) return;
    const ok = await writeClipboard(text);
    if (!ok) {
      selectTargetText(target);
    }
    reportCopy(button, ok);
  }

  function initCopyControls() {
    document.addEventListener("click", (event) => {
      if (event.defaultPrevented || !(event.target instanceof Element)) return;
      const button = event.target.closest("[data-copy-target], button[command^='--copy']");
      if (!button || button.disabled || button.getAttribute("aria-disabled") === "true") return;
      const targetId = button.getAttribute("data-copy-target") || button.getAttribute("commandfor") || "";
      const target = targetId ? document.getElementById(targetId) : null;
      if (target) copyFromTarget(button, target);
    });
  }

  /* ------------------------------------------------------------------------
     8. Viewport-Gated Showcase Video Controls (WCAG 2.2.2)
     ------------------------------------------------------------------------ */
  function initShowcaseVideos() {
    const videos = Array.from(document.querySelectorAll("video[data-autoplay-video]"));
    if (!videos.length) return;

    const userPaused = new WeakSet();
    const userForcedPlay = new WeakSet();
    const visibleVideos = new WeakSet();

    const syncButton = (video, playing) => {
      if (!video.id) return;
      const btn = document.querySelector(`[data-video-toggle="${CSS.escape(video.id)}"]`);
      if (!btn) return;
      btn.setAttribute("data-playing", String(playing));
      const labelEl = btn.querySelector(".video-toggle__text");
      if (labelEl) labelEl.textContent = playing ? "暂停演示" : "播放演示";
      const baseTitle =
        video.getAttribute("aria-label")?.replace(/\s*无声演示视频$/, "") || "演示视频";
      btn.setAttribute("aria-label", `${playing ? "暂停演示" : "播放演示"}：${baseTitle}`);
    };

    const tryPlay = (video) => {
      if (document.hidden || video.closest("[hidden]")) return;
      const promise = video.play();
      if (promise && typeof promise.then === "function") {
        promise.then(() => syncButton(video, true)).catch(() => syncButton(video, false));
      } else {
        syncButton(video, !video.paused);
      }
    };

    for (const video of videos) {
      video.removeAttribute("controls");
      video.addEventListener("play", () => syncButton(video, true));
      video.addEventListener("pause", () => syncButton(video, false));
      video.addEventListener("showcase:activated", () => {
        if (!reducedMotionQuery.matches && !userPaused.has(video)) {
          tryPlay(video);
        }
      });
      syncButton(video, !video.paused);
    }

    document.addEventListener("click", (event) => {
      if (!(event.target instanceof Element)) return;
      const btn = event.target.closest("[data-video-toggle]");
      if (!btn) return;
      const video = document.getElementById(btn.getAttribute("data-video-toggle") || "");
      if (!video) return;

      if (video.paused) {
        userPaused.delete(video);
        userForcedPlay.add(video);
        tryPlay(video);
      } else {
        userPaused.add(video);
        userForcedPlay.delete(video);
        video.pause();
      }
    });

    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const video = entry.target;
            if (entry.isIntersecting && !video.closest("[hidden]")) {
              visibleVideos.add(video);
              if (!reducedMotionQuery.matches && !userPaused.has(video)) {
                tryPlay(video);
              }
            } else {
              visibleVideos.delete(video);
              if (!video.paused) video.pause();
            }
          }
        },
        { threshold: 0.3 },
      );
      for (const video of videos) observer.observe(video);
    }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        for (const video of videos) {
          if (!video.paused) video.pause();
        }
      } else if (!reducedMotionQuery.matches) {
        for (const video of videos) {
          if (visibleVideos.has(video) && !userPaused.has(video) && !video.closest("[hidden]")) {
            tryPlay(video);
          }
        }
      }
    });

    reducedMotionQuery.addEventListener("change", (event) => {
      if (event.matches) {
        for (const video of videos) {
          if (!userForcedPlay.has(video)) video.pause();
        }
      }
    });
  }

  /* ------------------------------------------------------------------------
     9. Native <dialog closedby="any"> Lightbox (Dynamic <img> mount)
     ------------------------------------------------------------------------ */
  function initLightbox() {
    const dialog = document.getElementById("image-lightbox");
    const stage = dialog?.querySelector("[data-lightbox-stage]");
    const caption = document.getElementById("lightbox-caption");
    if (!dialog || !stage || !caption) return;

    const clearStage = () => {
      stage.replaceChildren();
    };

    document.addEventListener("click", (event) => {
      if (!(event.target instanceof Element)) return;
      const trigger = event.target.closest("[data-lightbox-src]");
      if (trigger) {
        const src = trigger.getAttribute("data-lightbox-src") || "";
        const alt = trigger.getAttribute("data-lightbox-alt") || "";
        const text = trigger.getAttribute("data-lightbox-caption") || alt || "图片预览";
        if (!src) return;

        const img = document.createElement("img");
        img.className = "lightbox-img";
        img.src = src;
        img.alt = alt;
        stage.replaceChildren(img);
        caption.textContent = text;

        if (typeof dialog.showModal === "function") {
          dialog.showModal();
        } else {
          dialog.setAttribute("open", "");
        }
        return;
      }

      if (event.target.closest("[data-lightbox-close]")) {
        if (typeof dialog.close === "function") dialog.close();
        else dialog.removeAttribute("open");
      }
    });

    dialog.addEventListener("close", clearStage);

    if (typeof HTMLDialogElement !== "undefined" && !("closedBy" in HTMLDialogElement.prototype)) {
      dialog.addEventListener("click", (event) => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        const inside =
          rect.top <= event.clientY &&
          event.clientY <= rect.top + rect.height &&
          rect.left <= event.clientX &&
          event.clientX <= rect.left + rect.width;
        if (!inside && typeof dialog.close === "function") {
          dialog.close();
        }
      });
    }
  }

  /* ------------------------------------------------------------------------
     10. Unified Tag Filter + Real-Time Keyword Search (singer & combos)
     ------------------------------------------------------------------------ */
  function initFiltersAndSearch() {
    const scopes = Array.from(document.querySelectorAll("[data-filter-scope]"));
    if (!scopes.length) return;

    for (const scope of scopes) {
      const group = scope.querySelector("[data-filter-group]");
      const searchInput = scope.querySelector("[data-filter-search]");
      const items = Array.from(scope.querySelectorAll("[data-filter-item], [data-guide-item]"));
      const branches = Array.from(scope.querySelectorAll("[data-filter-branch]"));
      const status = scope.querySelector("[data-filter-status]");
      const emptyBox = scope.querySelector("[data-filter-empty]");
      const resetBtn = scope.querySelector("[data-filter-reset]");
      const unit = scope.getAttribute("data-filter-unit") || "项";
      const buttons = group ? Array.from(group.querySelectorAll("[data-filter-tag]")) : [];

      if (!items.length) continue;

      let selectedTag =
        buttons.find((b) => b.getAttribute("aria-pressed") === "true")?.getAttribute("data-filter-tag") ||
        "全部";

      const itemSearchCache = new WeakMap();
      for (const item of items) {
        const raw = `${item.getAttribute("data-tags") || ""} ${item.textContent || ""}`.toLowerCase();
        itemSearchCache.set(item, raw);
      }

      const apply = (animate = true) => {
        const query = (searchInput?.value || "").trim().toLowerCase();
        let visibleCount = 0;
        const toAnimate = [];

        for (const btn of buttons) {
          btn.setAttribute("aria-pressed", String(btn.getAttribute("data-filter-tag") === selectedTag));
        }

        for (const item of items) {
          const tags = (item.getAttribute("data-tags") || "")
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean);
          const tagMatch = selectedTag === "全部" || tags.includes(selectedTag);
          const searchMatch = !query || (itemSearchCache.get(item) || "").includes(query);
          const match = tagMatch && searchMatch;
          const wasHidden = item.hidden;

          item.hidden = !match;
          clearEnterClass(item, "is-filter-enter", (el) => {
            el.style.animationDelay = "";
          });
          if (match) {
            if (item.hasAttribute("data-reveal")) {
              item.setAttribute("data-reveal-state", "done");
            }
            if (!reducedMotionQuery.matches && (animate || wasHidden)) {
              const delayMs = Math.min(visibleCount, 4) * 30;
              toAnimate.push({ item, delayMs });
            }
            visibleCount += 1;
          }
        }

        if (toAnimate.length) {
          void scope.offsetWidth;
          for (const { item, delayMs } of toAnimate) {
            item.style.animationDelay = `${delayMs}ms`;
            triggerEnterClass(item, "is-filter-enter", 350 + delayMs, (el) => {
              el.style.animationDelay = "";
            });
          }
        }

        for (const branch of branches) {
          const branchItems = branch.querySelectorAll("[data-filter-item], [data-guide-item]");
          const hasVisible = Array.from(branchItems).some((el) => !el.hidden);
          branch.hidden = !hasVisible;
        }

        if (emptyBox) {
          emptyBox.hidden = visibleCount > 0;
        }

        if (status) {
          if (visibleCount === 0) {
            status.textContent = "未找到匹配条目";
          } else if (selectedTag === "全部" && !query) {
            status.textContent = `当前显示全部 ${visibleCount} ${unit}`;
          } else {
            const parts = [];
            if (selectedTag !== "全部") parts.push(`分类「${selectedTag}」`);
            if (query) parts.push(`关键词「${searchInput.value.trim()}」`);
            status.textContent = `${parts.join(" · ")}，共 ${visibleCount} ${unit}`;
          }
        }
      };

      const resetFilters = () => {
        selectedTag = "全部";
        if (searchInput) searchInput.value = "";
        apply(true);
      };

      if (group) {
        group.addEventListener("click", (event) => {
          if (!(event.target instanceof Element)) return;
          const btn = event.target.closest("[data-filter-tag]");
          if (!btn) return;
          const tag = btn.getAttribute("data-filter-tag");
          if (tag) {
            selectedTag = tag;
            apply(true);
          }
        });
      }

      if (searchInput) {
        searchInput.addEventListener("input", () => apply(false));
      }

      if (resetBtn) {
        resetBtn.addEventListener("click", () => {
          resetFilters();
          if (searchInput) searchInput.focus();
          else if (buttons[0]) buttons[0].focus();
        });
      }

      scope.addEventListener("filter:reset", resetFilters);
    }
  }

  /* ------------------------------------------------------------------------
     11. #combo-* Anchor Reveal (Auto-Reset Hidden Filters + Highlight Flash)
     ------------------------------------------------------------------------ */
  function initComboHashReveal() {
    const highlightTimers = new WeakMap();

    const revealHashTarget = () => {
      const rawHash = window.location.hash;
      if (!rawHash || rawHash.length < 2) return;
      let id;
      try {
        id = decodeURIComponent(rawHash.slice(1));
      } catch {
        id = rawHash.slice(1);
      }
      const target = document.getElementById(id);
      if (!target) return;

      const isComboTarget =
        id.startsWith("combo-") ||
        target.matches(".combo-row, [data-combo-card]") ||
        Boolean(target.closest("details[data-archive-disclosure]"));
      if (!isComboTarget) return;

      const scope = target.closest("[data-filter-scope]");
      if (scope && (target.hidden || target.closest("[hidden]"))) {
        scope.dispatchEvent(new CustomEvent("filter:reset"));
      }

      const disclosure = target.closest("details[data-archive-disclosure]");
      if (disclosure && !disclosure.open) {
        disclosure.open = true;
      }
      if (target.hasAttribute("data-reveal")) {
        target.setAttribute("data-reveal-state", "done");
      }

      clearTimeout(highlightTimers.get(target));
      target.classList.remove("is-highlighted");
      void target.offsetWidth;
      target.classList.add("is-highlighted");

      requestAnimationFrame(() => {
        target.scrollIntoView({
          behavior: reducedMotionQuery.matches ? "auto" : "smooth",
          block: "center",
        });
      });

      highlightTimers.set(
        target,
        setTimeout(() => target.classList.remove("is-highlighted"), 2600),
      );
    };

    revealHashTarget();
    window.addEventListener("hashchange", revealHashTarget);
  }

  /* ------------------------------------------------------------------------
     12. Article TOC Scroll-Spy + Reading Progress Indicator
     ------------------------------------------------------------------------ */
  function initArticleToc() {
    const sections = Array.from(document.querySelectorAll("[data-article-section]"));
    const links = Array.from(document.querySelectorAll("[data-toc-link]"));
    const articleBody = document.querySelector(".article-body");
    const progressBar = document.querySelector("[data-toc-progress]");
    const progressLabel = document.querySelector("[data-toc-progress-label]");
    if (!sections.length || !links.length) return;

    const intersecting = new Set();

    const setActive = (id) => {
      for (const link of links) {
        link.classList.toggle("is-active", link.getAttribute("data-toc-link") === id);
      }
    };

    setActive(sections[0].id);

    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) intersecting.add(entry.target);
            else intersecting.delete(entry.target);
          }
          if (intersecting.size > 0) {
            const topActive = sections.find((sec) => intersecting.has(sec));
            if (topActive) setActive(topActive.id);
          } else if (window.scrollY < 140) {
            setActive(sections[0].id);
          }
        },
        { rootMargin: "-18% 0px -66% 0px", threshold: 0 },
      );
      for (const sec of sections) observer.observe(sec);
    }

    if (articleBody && (progressBar || progressLabel)) {
      let rafId = 0;
      const syncProgress = () => {
        rafId = 0;
        const rect = articleBody.getBoundingClientRect();
        const total = Math.max(1, articleBody.offsetHeight - window.innerHeight * 0.6);
        const passed = Math.max(0, -rect.top + window.innerHeight * 0.2);
        const ratio = clamp01(passed / total);
        if (progressBar) {
          progressBar.style.setProperty("--toc-progress", ratio.toFixed(4));
        }
        if (progressLabel) {
          progressLabel.textContent = `${Math.round(ratio * 100)}%`;
        }
      };
      const requestSync = () => {
        if (rafId) return;
        rafId = requestAnimationFrame(syncProgress);
      };
      syncProgress();
      window.addEventListener("scroll", requestSync, { passive: true });
      window.addEventListener("resize", requestSync, { passive: true });
    }

    const mobileDetails = document.querySelector(".mobile-toc__details");
    if (mobileDetails) {
      mobileDetails.addEventListener("click", (event) => {
        if (event.target instanceof Element && event.target.closest("a")) mobileDetails.open = false;
      });
    }
  }

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */
  initHeroAtmosphere();
  initHeroMouseParallax();
  initCursorHalo();
  initButtonRipples();
  initHeaderAndScrollCinema();
  initCipherDecode();
  initSurfaceTilt();
  initHeroMagneticPrimary();
  initSurfaceSheen();
  initScrollChoreography();
  initSequenceTabs();
  initClipTheater();
  initCurtainPortals();
  initMobileDrawer();
  initCopyControls();
  initShowcaseVideos();
  initLightbox();
  initFiltersAndSearch();
  initComboHashReveal();
  initArticleToc();
})();
