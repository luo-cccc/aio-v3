/* ui/dom.mjs — Pure DOM Builders, Tablist Helper & Formatters (zero innerHTML). */

import { PCT_KEYS } from "../state/field-specs.mjs";

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

export function mkBtn(className, text, onClick) {
  const b = el("button", className, text);
  b.type = "button";
  if (onClick) b.addEventListener("click", onClick);
  return b;
}

export function bindTablistKeys(list) {
  list.addEventListener("keydown", (ev) => {
    const tabs = [...list.querySelectorAll('[role="tab"]:not(:disabled)')];
    const cur = tabs.indexOf(ev.target);
    if (cur < 0 || !tabs.length) return;
    const len = tabs.length;
    const next =
      ev.key === "ArrowRight" ? (cur + 1) % len :
      ev.key === "ArrowLeft" ? (cur - 1 + len) % len :
      ev.key === "Home" ? 0 :
      ev.key === "End" ? len - 1 : -1;
    if (next < 0) return;
    ev.preventDefault();
    const t = tabs[next];
    const tid = t.id;
    t.click();
    (t.isConnected ? t : tid ? document.getElementById(tid) : null)?.focus();
  });
}

export function fmtStepTick(key, delta) {
  if (delta === 0) return "当前";
  if (PCT_KEYS.has(key)) return `+${delta}%`;
  if (delta >= 10000 && delta % 10000 === 0) return `+${delta / 10000}万`;
  if (delta >= 1000 && delta % 1000 === 0) return `+${delta / 1000}k`;
  return `+${delta}`;
}

export function fmtInt(value) {
  if (!Number.isFinite(value)) return "—";
  return Math.round(value).toLocaleString("zh-CN");
}

export function fmtNum(value, decimals = 1) {
  if (!Number.isFinite(value)) return "—";
  if (Math.abs(value) >= 100) {
    return Math.round(value).toLocaleString("zh-CN");
  }
  return Number(value.toFixed(decimals)).toLocaleString("zh-CN", {
    maximumFractionDigits: decimals,
  });
}

export function fmtDelta(key, value) {
  if (!Number.isFinite(value)) return "—";
  if (PCT_KEYS.has(key)) {
    return `${value < 10 ? value.toFixed(2) : value.toFixed(1)}%`;
  }
  if (value < 1) return `${value.toFixed(2)} 点`;
  return `${Math.ceil(value).toLocaleString("zh-CN")} 点`;
}

export function fmtInputVal(value) {
  if (value === null || value === undefined || value === "") return "";
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  return String(n);
}

export function formatDiffVal(key, val) {
  if (key === "divinity" && (val === null || val === undefined)) return "同副本";
  if (key === "pathway") return Number.isFinite(val) ? `×${val.toFixed(2)}` : "—";
  const unit = PCT_KEYS.has(key) ? "%" : "";
  return `${fmtNum(val)}${unit}`;
}

export function formatSignedPctNum(v, decimals = 2) {
  if (!Number.isFinite(v)) return "0.00";
  return `${v >= 0 ? "+" : ""}${v.toFixed(decimals)}`;
}

export function fallbackCopy(text, done) {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    done(ok);
  } catch {
    done(false);
  }
}
