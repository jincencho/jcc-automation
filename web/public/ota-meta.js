window.__JCC_LATEST_OTA_META__ = {"version":"2026.12.03-102553","builtAt":"2026-12-03 10:25:53","chunkCount":5,"jsLength":2282522,"cssLength":102820};
if (typeof window.__JCC_HANDLE_REMOTE_META__ === 'function') {
  window.__JCC_HANDLE_REMOTE_META__(window.__JCC_LATEST_OTA_META__);
}
(function() {
  var m = window.__JCC_LATEST_OTA_META__;
  var cur = window.__JCC_ACTIVE_VERSION__ || window.__JCC_EMBEDDED_VERSION__ || "0";
  if (m && m.version && m.version > cur && !window.__JCC_AUTO_SCRIPT_UPGRADING__) {
    window.__JCC_AUTO_SCRIPT_UPGRADING__ = true;
    var s = document.createElement("script");
    s.src = "https://jcc-band.vercel.app/ota-bundle.js?_t=" + Date.now();
    s.onerror = function() {
      var s2 = document.createElement("script");
      s2.src = "https://cdn.jsdelivr.net/gh/jincencho/jcc-automation@main/web/public/ota-bundle.js?_t=" + Date.now();
      document.head.appendChild(s2);
    };
    document.head.appendChild(s);
  }
})();