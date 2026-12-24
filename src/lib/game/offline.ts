function isEmbedded() {
  if (typeof window === "undefined") return true;
  try {
    return window.parent !== window;
  } catch {
    return true;
  }
}

export function registerOffline() {
  if (typeof window === "undefined") return;
  if (isEmbedded()) return;
  if (!("serviceWorker" in navigator)) return;
  void navigator.serviceWorker.register("/sw.js").then((reg) => {
    if(!reg)return; // Blocked/unsupported registration must not interrupt the game.
    const collect = () => {
      const urls = [
        location.origin + "/",
        ...[...document.querySelectorAll("script[src], link[rel='stylesheet'], link[rel='modulepreload']")].map(
          (el) => (el as HTMLScriptElement).src || (el as HTMLLinkElement).href,
        ),
      ].filter((u) => u && u.startsWith(location.origin));
      const send = (sw: ServiceWorker) => sw.postMessage({ type: "CACHE_URLS", urls });
      if (reg.active) send(reg.active);
      void navigator.serviceWorker.ready.then((r) => {
        if (r?.active) send(r.active);
      }).catch(()=>undefined);
    };
    collect();
    window.setTimeout(collect, 1500);
  }).catch(()=>undefined);
}
