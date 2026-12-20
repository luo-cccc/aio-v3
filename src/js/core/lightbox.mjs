import { bindDialogBackdropClose, closeDialog, openDialog } from "./dom.mjs";

const FIG_SEL = ".article-figure, .figure-breakout, .article-figure--breakout, .cinema-plate, .featured-dossier__media, .keyart-aperture";

function fromFigure(img) {
  const fig = img.closest?.(FIG_SEL);
  if (!fig) return null;
  const tr = fig.querySelector("[data-lightbox-src]");
  const src = tr?.getAttribute("data-lightbox-src") || img.getAttribute("data-lightbox-src") || img.currentSrc || img.getAttribute("src") || "";
  if (!src) return null;
  const alt = tr?.getAttribute("data-lightbox-alt") || img.getAttribute("alt") || "";
  const cap = tr?.getAttribute("data-lightbox-caption") || fig.querySelector(".article-figure__caption, .cinema-plate__title, .featured-dossier__caption, .keyart-caption-bar__title")?.textContent?.trim() || alt || "图片预览";
  return { src, alt, caption: cap };
}

export function initLightbox() {
  const dlg = document.getElementById("image-lightbox");
  const stage = dlg?.querySelector("[data-lightbox-stage]");
  const capEl = document.getElementById("lightbox-caption");
  if (!dlg || !stage || !capEl) return () => {};

  const clear = () => stage.replaceChildren();
  const show = ({ src, alt = "", caption = "图片预览" }) => {
    if (!src) return;
    const img = Object.assign(document.createElement("img"), { className: "lightbox-img", src, alt });
    stage.replaceChildren(img);
    capEl.textContent = caption || alt || "图片预览";
    openDialog(dlg);
  };

  const onClick = (e) => {
    const t = e.target;
    if (!t?.closest) return;
    const tr = t.closest("[data-lightbox-src]");
    if (tr) {
      const alt = tr.getAttribute("data-lightbox-alt") || "";
      return show({ src: tr.getAttribute("data-lightbox-src") || "", alt, caption: tr.getAttribute("data-lightbox-caption") || alt || "图片预览" });
    }
    if (t.closest("[data-lightbox-close]")) return closeDialog(dlg);
    if (String(t.tagName || "").toUpperCase() === "IMG" && !t.closest("a, button, dialog")) {
      const p = fromFigure(t);
      if (p) show(p);
    }
  };

  document.addEventListener("click", onClick);
  dlg.addEventListener("close", clear);
  bindDialogBackdropClose(dlg);
  return () => {
    document.removeEventListener("click", onClick);
    dlg.removeEventListener("close", clear);
  };
}
