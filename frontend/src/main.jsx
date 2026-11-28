import { createRoot } from "react-dom/client";
import { Capacitor } from "@capacitor/core";
import App from "./App";
import "./styles.css";

createRoot(document.getElementById("root")).render(<App />);

// PWA: chỉ đăng ký service worker khi chạy trên trình duyệt. Trong WebView native
// SW không hoạt động đúng và làm chậm khởi động — app đã có bundle offline sẵn.
const isNative = Capacitor.isNativePlatform();
if (
  !isNative &&
  "serviceWorker" in navigator &&
  (window.isSecureContext || location.hostname === "localhost")
) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Không làm gián đoạn app nếu trình duyệt từ chối SW (vd: HTTP LAN)
    });
  });
}
