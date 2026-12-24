/* ==========================================================================
   ui/importer-loader.mjs — Lazy Classic <script> Loader for calc-importer
   Works under local static preview & Cloudflare Workers (zero CORS / zero dynamic import).
   ========================================================================== */

export function createImporterLoader({ importerHref = "", preloaded = null } = {}) {
  let cached = preloaded && typeof preloaded.openImportDialog === "function" ? preloaded : null;
  let pending = null;

  function getLoaded() {
    if (cached) return cached;
    if (
      typeof window !== "undefined" &&
      window.__LAOLUO_CALC_IMPORTER__ &&
      typeof window.__LAOLUO_CALC_IMPORTER__.openImportDialog === "function"
    ) {
      cached = window.__LAOLUO_CALC_IMPORTER__;
      return cached;
    }
    return null;
  }

  function load() {
    const existing = getLoaded();
    if (existing) return Promise.resolve(existing);
    if (!importerHref) {
      return Promise.reject(new Error("导入模块暂未配置，请直接手动输入面板属性。"));
    }
    if (pending) return pending;

    pending = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = importerHref;
      script.async = true;
      script.addEventListener("load", () => {
        const api = getLoaded();
        if (!api) {
          script.parentNode?.removeChild(script);
          pending = null;
          reject(new Error("面板导入模块初始化为空，请刷新页面后重试。"));
          return;
        }
        resolve(api);
      });
      script.addEventListener("error", () => {
        script.parentNode?.removeChild(script);
        pending = null;
        reject(new Error("面板导入模块加载失败，请检查网络或刷新重试。"));
      });
      document.head.appendChild(script);
    });

    return pending;
  }

  return {
    getLoaded,
    load,
    hasSource: Boolean(cached || importerHref),
  };
}
