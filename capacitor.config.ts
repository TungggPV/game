import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.tunggg.elementarmor",
  appName: "Hào Quang Giáp",
  webDir: "dist",
  ios: {
    contentInset: "never",
    allowsLinkPreview: false,
    scrollEnabled: false,
    backgroundColor: "#05080e",
    preferredContentMode: "mobile",
  },
};

export default config;
