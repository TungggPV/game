import Phaser from "phaser";
import { GAME_HEIGHT, GAME_WIDTH } from "./config/constants";
import { BootScene } from "./scenes/BootScene";
import { CodexScene } from "./scenes/CodexScene";
import { DispatchScene } from "./scenes/DispatchScene";
import { FrontierScene } from "./scenes/FrontierScene";
import { GameScene } from "./scenes/GameScene";
import { MenuScene } from "./scenes/MenuScene";
import { UIScene } from "./scenes/UIScene";
import { WorkshopScene } from "./scenes/WorkshopScene";
import { TrainingScene } from "./scenes/TrainingScene";
import { bindTouchControls } from "./systems/controls";
import { accountView, initializeAccount, onAccountChanged } from "./systems/account";
import { getGameAudioContext } from "./systems/music";
import { closeLoginGate, openLoginGate } from "./ui/playerPanel";

bindTouchControls();

const params = new URLSearchParams(window.location.search);
const forceMobile = params.get("mobile") === "1";
if (forceMobile) {
  document.body.classList.add("force-mobile");
}

const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent)
  || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isNative = Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());
if (forceMobile || isIOS || isNative || window.matchMedia("(pointer: coarse)").matches) {
  document.body.classList.add("mobile-ui");
}
if (forceMobile || isIOS || isNative || !document.documentElement.requestFullscreen) {
  document.body.classList.add("no-fullscreen");
}

// Unlock WebAudio on first iOS Safari / WKWebView touch or click gesture.
const unlockIosAudio = () => {
  const ctx = getGameAudioContext();
  if (ctx && ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }
  window.removeEventListener("pointerdown", unlockIosAudio);
  window.removeEventListener("touchstart", unlockIosAudio);
  window.removeEventListener("keydown", unlockIosAudio);
};
window.addEventListener("pointerdown", unlockIosAudio, { passive: true });
window.addEventListener("touchstart", unlockIosAudio, { passive: true });
window.addEventListener("keydown", unlockIosAudio, { passive: true });

const fsBtn = document.getElementById("fullscreenBtn");
if (fsBtn) {
  fsBtn.addEventListener("click", () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });
}

const launchGame = () => new Phaser.Game({
  type: Phaser.AUTO,
  parent: "gameMount",
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: "#02070d",
  fps: { target: 240, min: 30, limit: 0, forceSetTimeOut: false, smoothStep: false },
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  render: { antialias: true, antialiasGL: true, powerPreference: "high-performance", roundPixels: false, batchSize: 4096 },
  input: { activePointers: 6 },
  scene: [BootScene, MenuScene, GameScene, UIScene, WorkshopScene, CodexScene, TrainingScene, DispatchScene, FrontierScene],
});

let game: Phaser.Game | undefined;
function syncGameAccess() {
  if (!accountView().verified) {
    if (game) {
      window.location.reload();
      return;
    }
    document.body.classList.add("auth-locked");
    openLoginGate();
    return;
  }
  if (game) return;
  closeLoginGate();
  document.body.classList.remove("auth-locked");
  game = launchGame();
  (window as unknown as { __game: Phaser.Game }).__game = game;
}
onAccountChanged(syncGameAccess);
initializeAccount();
syncGameAccess();
