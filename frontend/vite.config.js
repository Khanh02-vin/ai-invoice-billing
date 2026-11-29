import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: { outDir: "dist" },
  server: {
    port: 5173,
    // Nghe mọi interface: cần cho điện thoại vào qua LAN / Tailscale.
    host: true,
    // Vite chặn host lạ mặc định — mở cho tên miền tunnel (Tailscale / Cloudflare).
    allowedHosts: [".ts.net", ".trycloudflare.com"],
  },
  // Bản build để xem thử qua LAN/tunnel.
  preview: {
    port: 5175,
    host: true,
    allowedHosts: [".ts.net", ".trycloudflare.com"],
  },
});
