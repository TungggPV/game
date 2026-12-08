import Phaser from "phaser";
import { AIM_DRAG_THRESHOLD, AIM_GESTURE_RADIUS, aimFromDrag, isAimSlot, type AimSlot, type SkillAim, type SkillAimInput } from "./skillAim";

export type Action = "left" | "right" | "jump" | "dash" | "basic" | "skill1" | "skill2" | "ultimate" | "setUltimate";
export const ACTIONS: Action[] = ["left", "right", "jump", "dash", "basic", "skill1", "skill2", "ultimate", "setUltimate"];

export interface Controls {
  poll(): Iterable<Action>;
  axisX(): number;
  down(action: Action): boolean;
  takeAim?(slot: AimSlot): SkillAimInput | undefined;
}

const K = Phaser.Input.Keyboard.KeyCodes;

const KEYMAP: Record<0 | 1, Record<Action, number[]>> = {
  0: {
    left: [K.A],
    right: [K.D],
    jump: [K.W, K.SPACE],
    dash: [K.SHIFT, K.F],
    basic: [K.J],
    skill1: [K.K],
    skill2: [K.L],
    ultimate: [K.U, K.I],
    setUltimate: [K.O],
  },
  1: {
    left: [K.LEFT],
    right: [K.RIGHT],
    jump: [K.UP],
    dash: [K.DOWN, K.NUMPAD_ZERO],
    basic: [K.NUMPAD_ONE, K.COMMA],
    skill1: [K.NUMPAD_TWO, K.PERIOD],
    skill2: [K.NUMPAD_THREE, K.FORWARD_SLASH],
    ultimate: [K.NUMPAD_FOUR, K.QUOTES],
    setUltimate: [K.NUMPAD_FIVE],
  },
};

// ---- Touch (Virtual thumbstick and action pad, P1 only) ----
const touchHeld = new Set<string>();
const touchPressed = new Map<string, number>();
const queuedTouchAims = new Map<AimSlot, SkillAimInput>();
let inputOrder = 0;
const pressTouch = (action: string) => {
  if (touchPressed.has(action)) return false;
  touchPressed.set(action, ++inputOrder);
  return true;
};
let touchAxis = 0;
let stickJumpHeld = false;
const buttonPointers = new Map<number, { action: string; button: HTMLButtonElement }>();
let resetTouchInputFn: (() => void) | null = null;
type AimGesture = {
  pointer: number; slot: AimSlot; button: HTMLButtonElement;
  startX: number; startY: number; centerX: number; centerY: number;
  cancelled: boolean; aim?: SkillAim;
};
let aimGesture: AimGesture | undefined;
let aimCancelEl: HTMLElement | null = null;
let aimThumbEl: HTMLElement | null = null;

export function activeTouchAim() {
  return aimGesture;
}

export function cancelTouchSkillAim() {
  if (!aimGesture) return;
  aimGesture.button.classList.remove("is-aiming", "is-pressed", "is-core-aligned");
  touchNavEl?.classList.remove("is-aiming", "is-cancelling");
  aimGesture = undefined;
}

export type TouchHudSync = {
  accentHex: string;
  energy: number;
  ultimateReady: boolean;
  ultimateCd: number;
  ultimateMax: number;
  ultimateCounterReady?: boolean;
  setUltimate?: { charge: number; ready: boolean; counterReady: boolean; name: string; color: string };
  skill1Cd: number;
  skill1Max: number;
  skill1Ready: boolean;
  skill2Cd: number;
  skill2Max: number;
  skill2Ready: boolean;
  dashCd: number;
  dashMax: number;
  comboQueue?: ReadonlyMap<Action, number>;
};

let touchNavEl: HTMLElement | null = null;
const COMBO_ACTIONS = ["basic", "skill1", "skill2", "ultimate"] as const;
const touchComboButtons = new Map<Action, HTMLButtonElement>();
type TouchCooldownSlot = "skill1" | "skill2" | "ultimate" | "dash";
const touchCdEls: Partial<Record<TouchCooldownSlot, { btn: HTMLButtonElement; cd: HTMLElement | null }>> = {};
let touchUltBtn: HTMLButtonElement | null = null;
let touchUltLabel: HTMLElement | null = null;
let touchSetUltBtn: HTMLButtonElement | null = null;
let touchSetUltPct: HTMLElement | null = null;
let lastSetUltimateState = "";
let lastAccentHex = "";
let lastEnergyPct = -1;
let lastUltReady: boolean | null = null;
let lastUltCounterReady = false;
const lastCdText: Record<string, string> = {};

const formatCd = (cd: number) => (cd >= 1 ? String(Math.ceil(cd)) : cd.toFixed(1));

export const bindTouchControls = () => {
  touchNavEl = document.querySelector<HTMLElement>(".touch-controls");
  aimCancelEl = document.getElementById("touchAimCancel");
  aimThumbEl = document.getElementById("touchAimThumb");
  for (const action of COMBO_ACTIONS) {
    const button = touchNavEl?.querySelector<HTMLButtonElement>(`[data-touch-action="${action}"]`);
    if (button) touchComboButtons.set(action, button);
  }
  document.querySelectorAll<HTMLButtonElement>("[data-touch-action]").forEach((button) => {
    const action = button.dataset.touchAction!;
    if (action === "skill1" || action === "skill2" || action === "dash" || action === "ultimate") {
      touchCdEls[action] = { btn: button, cd: button.querySelector<HTMLElement>(".touch-cd") };
    }
    if (action === "ultimate") {
      touchUltBtn = button;
      touchUltLabel = button.querySelector<HTMLElement>(".touch-label");
    } else if (action === "setUltimate") {
      touchSetUltBtn = button;
      touchSetUltPct = button.querySelector<HTMLElement>(".touch-main");
    }

    const start = (event: PointerEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const aimed = isAimSlot(action);
      if (aimed && aimGesture) return;
      try {
        button.setPointerCapture?.(event.pointerId);
      } catch {
        // Ignore synthetic pointer capture issues in automated browsers.
      }
      if (aimed) {
        const rect = button.getBoundingClientRect();
        aimGesture = {
          pointer: event.pointerId, slot: action, button, startX: event.clientX, startY: event.clientY,
          centerX: rect.left + rect.width / 2, centerY: rect.top + rect.height / 2, cancelled: false,
        };
        touchNavEl?.classList.add("is-aiming");
        button.classList.add("is-aiming", "is-pressed");
        updateAim(event);
        return;
      }
      buttonPointers.set(event.pointerId, { action, button });
      touchHeld.add(action);
      pressTouch(action);
      button.classList.add("is-pressed");
      navigator.vibrate?.(8);
    };

    const end = (event: PointerEvent) => {
      if (aimGesture?.pointer === event.pointerId && aimGesture.button === button) {
        const released = event.type === "pointerup";
        if (released) updateAim(event);
        const { slot, cancelled, aim } = aimGesture;
        cancelTouchSkillAim();
        if (released && !cancelled && pressTouch(slot)) queuedTouchAims.set(slot, aim ?? "auto");
        return;
      }
      const tracked = buttonPointers.get(event.pointerId);
      if (tracked?.button !== button) return;
      buttonPointers.delete(event.pointerId);
      const stillHeldByOther = Array.from(buttonPointers.values()).some((v) => v.action === tracked.action);
      if (stillHeldByOther) return;
      touchHeld.delete(tracked.action);
      button.classList.remove("is-pressed");
    };

    button.addEventListener("pointerdown", start);
    if (isAimSlot(action)) button.addEventListener("pointermove", updateAim);
    button.addEventListener("pointerup", end);
    button.addEventListener("pointercancel", end);
    button.addEventListener("lostpointercapture", end);
    button.addEventListener("click", (event) => {
      if (event.detail === 0 && pressTouch(action) && isAimSlot(action)) queuedTouchAims.set(action, "auto");
    });
    button.addEventListener("contextmenu", (e) => e.preventDefault());
  });

  // ---- Virtual Thumbstick (#touchStick) ----
  const stick = document.getElementById("touchStick");
  const knob = document.getElementById("touchStickKnob");
  let stickPointerId: number | null = null;
  let stickBounds: DOMRect | undefined;
  let stickDir: "left" | "right" | null = null;
  let stickJumpLatched = false;

  const setStickDir = (next: "left" | "right" | null) => {
    if (stickDir === next) return;
    stickDir = next;
    stick?.classList.toggle("dir-left", next === "left");
    stick?.classList.toggle("dir-right", next === "right");
  };

  const resetStick = () => {
    stickPointerId = null;
    stickBounds = undefined;
    stickJumpLatched = false;
    stickJumpHeld = false;
    touchAxis = 0;
    setStickDir(null);
    if (knob) knob.style.transform = "translate3d(0px, 0px, 0px)";
    stick?.classList.remove("is-active", "dir-left", "dir-right", "dir-up");
  };

  if (stick && knob) {
    const updateStick = (clientX: number, clientY: number) => {
      const rect = stickBounds ?? stick.getBoundingClientRect();
      const radius = rect.width * 0.39;
      if (radius <= 0) return;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > radius) {
        const scale = radius / dist;
        dx *= scale;
        dy *= scale;
      }
      knob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0px)`;
      const horizontal = dx / radius;
      const deadZone = 0.17;
      const travel = Math.max(0, (Math.abs(horizontal) - deadZone) / (1 - deadZone));
      touchAxis = Math.sign(horizontal) * travel * (0.72 + travel * 0.28);
      setStickDir(touchAxis < 0 ? "left" : touchAxis > 0 ? "right" : null);

      // Leave room for jumping diagonally and require a return toward neutral before rearming.
      if (dy < -radius * 0.59) {
        stick.classList.add("dir-up");
        if (!stickJumpLatched) {
          stickJumpLatched = true;
          pressTouch("jump");
          stickJumpHeld = true;
        }
      } else if (dy > -radius * 0.32) {
        stick.classList.remove("dir-up");
        if (stickJumpLatched) {
          stickJumpLatched = false;
          stickJumpHeld = false;
        }
      }
    };

    stick.addEventListener("pointerdown", (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (stickPointerId !== null) return;
      stickPointerId = e.pointerId;
      stickBounds = stick.getBoundingClientRect();
      try {
        stick.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore synthetic pointer capture issues.
      }
      stick.classList.add("is-active");
      updateStick(e.clientX, e.clientY);
    });

    stick.addEventListener("pointermove", (e: PointerEvent) => {
      if (e.pointerId !== stickPointerId) return;
      e.preventDefault();
      updateStick(e.clientX, e.clientY);
    });

    const endStick = (e: PointerEvent) => {
      if (e.pointerId !== stickPointerId) return;
      resetStick();
    };

    stick.addEventListener("pointerup", endStick);
    stick.addEventListener("pointercancel", endStick);
    stick.addEventListener("lostpointercapture", endStick);
    stick.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  const resetAll = () => {
    cancelTouchSkillAim();
    queuedTouchAims.clear();
    touchHeld.clear();
    touchPressed.clear();
    for (const entry of buttonPointers.values()) entry.button.classList.remove("is-pressed");
    buttonPointers.clear();
    document.querySelectorAll<HTMLButtonElement>("[data-touch-action].is-pressed").forEach((b) => b.classList.remove("is-pressed"));
    resetStick();
  };

  resetTouchInputFn = resetAll;
  window.addEventListener("blur", resetAll);
  window.addEventListener("orientationchange", resetAll);
  document.addEventListener("visibilitychange", resetAll);
};

function updateAim(event: PointerEvent) {
  const gesture = aimGesture;
  if (!gesture || event.pointerId !== gesture.pointer) return;
  const dx = event.clientX - gesture.startX;
  const dy = event.clientY - gesture.startY;
  const length = Math.hypot(dx, dy);
  const cancel = aimCancelEl?.getBoundingClientRect();
  gesture.cancelled = !!cancel && event.clientX >= cancel.left && event.clientX <= cancel.right
    && event.clientY >= cancel.top && event.clientY <= cancel.bottom;
  if (!gesture.cancelled && length >= AIM_DRAG_THRESHOLD) gesture.aim = aimFromDrag(dx, dy, gesture.aim);
  touchNavEl?.classList.toggle("is-cancelling", gesture.cancelled);
  const scale = length > 0 ? Math.min(1, AIM_GESTURE_RADIUS / length) : 1;
  if (aimThumbEl) aimThumbEl.style.transform =
    `translate3d(${gesture.centerX + dx * scale}px, ${gesture.centerY + dy * scale}px, 0)`;
}

export const setTouchSkillArt = (action: typeof COMBO_ACTIONS[number], url: string, name: string) => {
  const button = touchComboButtons.get(action);
  if (!button) return;
  button.classList.toggle("has-art", !!url);
  if (url) button.style.setProperty("--skill-art", `url("${url}")`);
  else button.style.removeProperty("--skill-art");
  button.title = name;
};

export const setTouchOverlayHidden = (hidden: boolean) => {
  if (typeof document === "undefined") return;
  if (hidden) {
    document.body.dataset.overlay = "open";
    resetTouchInputFn?.();
  } else {
    delete document.body.dataset.overlay;
  }
};

export const syncTouchHud = (state: TouchHudSync) => {
  if (!touchNavEl) return;
  for (const [action, button] of touchComboButtons) button.classList.toggle("is-buffered", state.comboQueue?.has(action) ?? false);
  if (state.accentHex !== lastAccentHex) {
    lastAccentHex = state.accentHex;
    touchNavEl.style.setProperty("--touch-accent", state.accentHex);
  }

  const slots: [TouchCooldownSlot, number, number][] = [
    ["skill1", state.skill1Cd, state.skill1Max],
    ["skill2", state.skill2Cd, state.skill2Max],
    ["dash", state.dashCd, state.dashMax],
    ["ultimate", state.ultimateCd, state.ultimateMax],
  ];
  for (const [key, cd, max] of slots) {
    const entry = touchCdEls[key];
    if (!entry) continue;
    const onCd = cd > 0.05;
    const label = onCd ? formatCd(cd) : "";
    if (lastCdText[key] !== label) {
      lastCdText[key] = label;
      entry.btn.classList.toggle("is-on-cd", onCd);
      if (entry.cd) entry.cd.textContent = label;
    }
    if (onCd && max > 0) {
      entry.btn.style.setProperty("--cd-pct", (Math.min(1, cd / max)).toFixed(3));
    }
  }

  touchCdEls.skill1?.btn.classList.toggle("is-low-energy", !state.skill1Ready && state.skill1Cd <= 0.05);
  touchCdEls.skill2?.btn.classList.toggle("is-low-energy", !state.skill2Ready && state.skill2Cd <= 0.05);

  if (touchUltBtn) {
    const pct = Math.max(0, Math.min(1, state.energy / 100));
    const rounded = Math.round(pct * 100);
    if (rounded !== lastEnergyPct) {
      lastEnergyPct = rounded;
      touchUltBtn.style.setProperty("--energy-pct", pct.toFixed(2));
    }
    const ready = state.ultimateReady;
    if (ready !== lastUltReady) {
      lastUltReady = ready;
      touchUltBtn.classList.toggle("is-ready", ready);
    }
    const counterReady = ready && !!state.ultimateCounterReady;
    if (lastUltCounterReady !== counterReady) {
      lastUltCounterReady = counterReady;
      touchUltBtn.classList.toggle("is-counter-ready", counterReady);
      touchUltBtn.setAttribute("aria-label", counterReady ? "Tuyệt kỹ Bẻ Mạch" : "Tuyệt kỹ");
      if (touchUltLabel) touchUltLabel.textContent = counterReady ? "BẺ MẠCH" : "TUYỆT KỸ";
    }
  }
  if (touchSetUltBtn) {
    const stateOfSet = state.setUltimate;
    const percent = stateOfSet ? Math.floor(stateOfSet.charge) : 0;
    const nextState = stateOfSet ? `${stateOfSet.name}:${percent}:${stateOfSet.ready}:${stateOfSet.counterReady}` : "";
    if (lastSetUltimateState !== nextState) {
      lastSetUltimateState = nextState;
      touchSetUltBtn.hidden = !stateOfSet;
      touchSetUltBtn.disabled = !stateOfSet?.ready;
      touchSetUltBtn.classList.toggle("is-ready", !!stateOfSet?.ready);
      touchSetUltBtn.classList.toggle("is-counter-ready", !!stateOfSet?.counterReady);
      if (stateOfSet) {
        touchSetUltBtn.setAttribute("aria-label", `${stateOfSet.name} · ${stateOfSet.counterReady ? "Bẻ Mạch" : `${percent}%`}`);
        touchSetUltBtn.style.setProperty("--button-accent", stateOfSet.color);
        touchSetUltBtn.style.setProperty("--energy-pct", (percent / 100).toFixed(2));
        if (touchSetUltPct) touchSetUltPct.textContent = stateOfSet.counterReady ? "BẺ" : stateOfSet.ready ? "✧" : `${percent}%`;
      }
    }
  }
};

export const consumeTouch = (action: string) => {
  return touchPressed.delete(action);
};

export const setSceneFlag = (scene: string) => {
  if (document.body.dataset.scene === scene) return;
  resetTouchInputFn?.();
  document.body.dataset.scene = scene;
  document.dispatchEvent(new Event("game-view-change"));
};

export const isMobileUi = (): boolean => {
  if (typeof document === "undefined" || typeof window === "undefined") return false;
  return (
    document.body.classList.contains("mobile-ui")
    || document.body.classList.contains("force-mobile")
    || window.matchMedia("(pointer: coarse)").matches
  );
};

export class PlayerControls implements Controls {
  private keys: Record<Action, Phaser.Input.Keyboard.Key[]>;
  private pending = new Map<Action, number>();
  private readonly polledAims = new Map<AimSlot, SkillAimInput>();

  constructor(scene: Phaser.Scene, private index: 0 | 1) {
    const kb = scene.input.keyboard!;
    const map = KEYMAP[index];
    this.keys = Object.fromEntries(
      ACTIONS.map((a) => [a, map[a].map((code) => kb.addKey(code, true, false))]),
    ) as Record<Action, Phaser.Input.Keyboard.Key[]>;
    for (const action of ACTIONS) {
      for (const key of this.keys[action]) key.on("down", () => {
        if (!this.pending.has(action)) this.pending.set(action, ++inputOrder);
      });
    }
  }

  /** Call once per frame before reading. */
  poll() {
    this.polledAims.clear();
    if (this.index === 0 && touchPressed.size) {
      for (const action of ACTIONS) {
        const order = touchPressed.get(action);
        if (order === undefined) continue;
        touchPressed.delete(action);
        if (isAimSlot(action)) {
          const aim = queuedTouchAims.get(action);
          queuedTouchAims.delete(action);
          if (aim && order < (this.pending.get(action) ?? Infinity)) this.polledAims.set(action, aim);
        }
        this.pending.set(action, Math.min(order, this.pending.get(action) ?? order));
      }
    }
    if (!this.pending.size) return [];
    const pressed = [...this.pending].sort((a, b) => a[1] - b[1]).map(([action]) => action);
    this.pending.clear();
    return pressed;
  }

  takeAim(slot: AimSlot) {
    const aim = this.polledAims.get(slot);
    this.polledAims.delete(slot);
    return aim;
  }

  down(a: Action) {
    return this.keys[a].some((k) => k.isDown)
      || (this.index === 0 && (touchHeld.has(a) || (a === "jump" && stickJumpHeld)));
  }

  axisX() {
    const left = this.down("left");
    const right = this.down("right");
    if (left || right) return Number(right) - Number(left);
    return this.index === 0 ? touchAxis : 0;
  }

}

export interface BotEntityRef {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  energy: number;
  facing: number;
  state: string;
  cooldowns: Record<string, number>;
  dead: boolean;
}

export class BotControls implements Controls {
  private held = new Set<Action>();
  private pressed = new Set<Action>();
  private lastTime = performance.now();
  private timer = 0;

  // Reaction delays per specification: Easy 400ms, Normal 250ms, Hard 150ms
  private readonly interval: number;

  constructor(
    private getBot: () => BotEntityRef | undefined,
    private getTarget: () => BotEntityRef | undefined,
    public difficulty: "easy" | "normal" | "hard" = "normal",
  ) {
    this.interval = difficulty === "easy" ? 0.4 : difficulty === "normal" ? 0.25 : 0.15;
  }

  poll() {
    this.pressed.clear();
    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.1);
    this.lastTime = now;

    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = this.interval;
      this.decide();
    }
    return this.pressed;
  }

  down(action: Action): boolean {
    return this.held.has(action);
  }

  axisX() {
    return Number(this.held.has("right")) - Number(this.held.has("left"));
  }

  private trigger(action: Action) {
    this.pressed.add(action);
  }

  private decide() {
    const bot = this.getBot();
    const target = this.getTarget();
    if (!bot || !target || bot.dead || target.dead) {
      this.held.clear();
      return;
    }

    const dx = target.x - bot.x;
    const dist = Math.abs(dx);
    const targetAttacking = target.state === "attack" || target.state === "cast";
    const targetJustDashed = target.state === "dash" || (target.cooldowns.dash > 0.35);

    this.held.clear();

    // 1. Defend / Dodge reaction (Normal & Hard)
    if (this.difficulty !== "easy" && targetAttacking && dist < 170) {
      const dodgeChance = this.difficulty === "hard" ? 0.95 : 0.75;
      if (Math.random() < dodgeChance) {
        if (bot.cooldowns.dash <= 0) {
          // Dash away from opponent or through them
          if (dx > 0) this.held.add("left");
          else this.held.add("right");
          this.trigger("dash");
          return;
        } else {
          // Jump over attack if dash is on cooldown
          this.trigger("jump");
          return;
        }
      }
    }

    // 2. Punish opponent dash recovery (Hard mode specific)
    if (this.difficulty === "hard" && targetJustDashed && dist < 160) {
      // Dash towards opponent or cast skill immediately
      if (dx > 0) this.held.add("right");
      else this.held.add("left");

      if (bot.energy >= 35 && (bot.cooldowns.skill1 <= 0 || bot.cooldowns.skill2 <= 0)) {
        if (bot.cooldowns.skill1 <= 0) this.trigger("skill1");
        else this.trigger("skill2");
      } else {
        this.trigger("basic");
      }
      return;
    }

    // 3. Ultimate execution
    if (bot.energy >= 100 && dist < 320) {
      this.trigger("ultimate");
      return;
    }

    // 4. Movement and Spacing
    if (dist > 90) {
      if (dx > 0) this.held.add("right");
      else this.held.add("left");

      // Airborne target interception
      if (target.y < bot.y - 45 && dist < 180 && Math.random() < 0.6) {
        this.trigger("jump");
      }
    } else {
      // In close combat range
      // Face target
      if (dx > 0) this.held.add("right");
      else this.held.add("left");

      // Basic combo
      this.trigger("basic");

      // Weave skills if off cooldown and energy is available
      const skillChance = this.difficulty === "hard" ? 0.7 : this.difficulty === "normal" ? 0.45 : 0.2;
      if (bot.energy >= 35 && Math.random() < skillChance) {
        if (bot.cooldowns.skill1 <= 0) {
          this.trigger("skill1");
        } else if (bot.cooldowns.skill2 <= 0) {
          this.trigger("skill2");
        }
      }
    }
  }
}
