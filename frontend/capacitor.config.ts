import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.quanh.ta",
  appName: "Quanh Ta",
  webDir: "dist",
  android: {
    allowMixedContent: false,
  },
  server: {
    // Mở link gợi ý quán ra khỏi WebView (bản đồ/gợi ý dùng OSM).
    allowNavigation: ["nominatim.openstreetmap.org"],
  },
};

export default config;
