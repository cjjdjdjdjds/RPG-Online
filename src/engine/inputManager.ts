import { HOTBAR_SLOTS } from '../../shared/constants';
import { InputMode, InputModePreference, PlayerInputPacket } from '../../shared/types';
import { soundEngine } from '../audio/soundEngine';

export interface InputCallbacks {
  onModeChanged?: (mode: InputMode) => void;
  onSpacePressed?: () => void;
  onInteractPressed?: () => void;
  onSwapOffhand?: () => void;
  onToggleInventory?: () => void;
  onToggleBuild?: () => void;
  onToggleMap?: () => void;
  onToggleClan?: () => void;
  onFocusChat?: () => void;
  onEscape?: () => void;
}

export class InputManager {
  public detectedMode: InputMode = 'keyboard';
  public preference: InputModePreference = 'auto';

  private keys = new Set<string>();
  private mouseDownLeft = false;
  private mouseDownRight = false;
  private mouseScreenX = 0;
  private mouseScreenY = 0;
  private aimAngle = 0;
  private activeSlot = 0;

  // Touch Twin-Stick state
  public touchMoveX = 0;
  public touchMoveY = 0;
  public touchAimActive = false;
  public touchAimAngle = 0;
  public touchAttackHeld = false;
  public touchShieldHeld = false;
  public touchSprintHeld = false;

  // Gamepad previous button state for edge triggers
  private prevGpButtons: boolean[] = [];
  private callbacks: InputCallbacks;
  public uiBlocked = false;

  constructor(callbacks: InputCallbacks = {}) {
    this.callbacks = callbacks;

    if (typeof window !== 'undefined') {
      const isCoarse =
        window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
      if (isCoarse && window.innerWidth <= 1024) {
        this.detectedMode = 'touch';
      }
      this.bindListeners();
    }
  }

  public getEffectiveMode(): InputMode {
    return this.preference === 'auto' ? this.detectedMode : this.preference;
  }

  public setPreference(pref: InputModePreference) {
    this.preference = pref;
    this.callbacks.onModeChanged?.(this.getEffectiveMode());
  }

  public setActiveSlot(slot: number) {
    this.activeSlot = ((slot % HOTBAR_SLOTS) + HOTBAR_SLOTS) % HOTBAR_SLOTS;
  }

  public getActiveSlot(): number {
    return this.activeSlot;
  }

  public getMouseScreenPos() {
    return { x: this.mouseScreenX, y: this.mouseScreenY };
  }

  private setDetectedMode(mode: InputMode) {
    if (this.detectedMode !== mode) {
      this.detectedMode = mode;
      if (this.preference === 'auto') {
        this.callbacks.onModeChanged?.(mode);
      }
    }
  }

  private isTypingInInput(): boolean {
    const el = document.activeElement;
    if (!el) return false;
    const tag = el.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select';
  }

  private bindListeners() {
    window.addEventListener('keydown', (e) => {
      soundEngine.unlock();
      this.setDetectedMode('keyboard');

      if (e.key === 'Escape') {
        this.callbacks.onEscape?.();
        return;
      }

      if (this.isTypingInInput()) return;

      const code = e.code;
      this.keys.add(code);

      if (code.startsWith('Digit')) {
        const num = Number(code.replace('Digit', ''));
        if (num >= 1 && num <= 9) {
          this.activeSlot = num - 1;
        }
      } else if (code === 'Space') {
        e.preventDefault();
        if (!e.repeat && !this.uiBlocked) this.callbacks.onSpacePressed?.();
      } else if (code === 'KeyE') {
        // Smart E: if shift or Tab -> Inventory, else check interact or inventory
        if (!e.repeat) this.callbacks.onInteractPressed?.();
      } else if (code === 'Tab' || code === 'KeyI' || code === 'KeyC') {
        e.preventDefault();
        if (!e.repeat) this.callbacks.onToggleInventory?.();
      } else if (code === 'KeyF') {
        if (!e.repeat) this.callbacks.onSwapOffhand?.();
      } else if (code === 'KeyB') {
        if (!e.repeat) this.callbacks.onToggleBuild?.();
      } else if (code === 'KeyM') {
        if (!e.repeat) this.callbacks.onToggleMap?.();
      } else if (code === 'KeyG') {
        if (!e.repeat) this.callbacks.onToggleClan?.();
      } else if (code === 'Enter' || code === 'KeyT') {
        if (!e.repeat && !this.uiBlocked) {
          e.preventDefault();
          this.callbacks.onFocusChat?.();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseDownLeft = false;
      this.mouseDownRight = false;
    });

    window.addEventListener('mousemove', (e) => {
      // Ignore synthetic mouse events right after touch
      if (this.detectedMode === 'touch' && e.movementX === 0 && e.movementY === 0) return;
      if (Math.abs(e.movementX) > 2 || Math.abs(e.movementY) > 2) {
        this.setDetectedMode('keyboard');
      }
      this.mouseScreenX = e.clientX;
      this.mouseScreenY = e.clientY;
    });

    window.addEventListener('mousedown', (e) => {
      soundEngine.unlock();
      const target = e.target as HTMLElement | null;
      if (target && target.closest('[data-ui-panel="true"]')) {
        return;
      }
      if (e.button === 0) this.mouseDownLeft = true;
      if (e.button === 2) this.mouseDownRight = true;
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseDownLeft = false;
      if (e.button === 2) this.mouseDownRight = false;
    });

    window.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    window.addEventListener(
      'wheel',
      (e) => {
        if (this.uiBlocked || this.isTypingInInput()) return;
        if (e.deltaY > 0) this.setActiveSlot(this.activeSlot + 1);
        else if (e.deltaY < 0) this.setActiveSlot(this.activeSlot - 1);
      },
      { passive: true }
    );

    window.addEventListener(
      'touchstart',
      () => {
        soundEngine.unlock();
        this.setDetectedMode('touch');
      },
      { passive: true }
    );

    window.addEventListener('gamepadconnected', () => {
      this.setDetectedMode('gamepad');
    });
  }

  public vibrateGamepad(durationMs = 90, strong = 0.5, weak = 0.3) {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    for (const gp of pads) {
      if (!gp) continue;
      const actuator = (gp as Gamepad & { vibrationActuator?: { playEffect: (t: string, p: object) => Promise<void> } })
        .vibrationActuator;
      if (actuator && typeof actuator.playEffect === 'function') {
        void actuator.playEffect('dual-rumble', {
          startDelay: 0,
          duration: durationMs,
          weakMagnitude: weak,
          strongMagnitude: strong,
        });
      }
    }
  }

  public sampleInput(playerScreenX: number, playerScreenY: number, camZoom = 1): PlayerInputPacket {
    // Poll Gamepad first to auto-detect controller movement/buttons!
    const gpState = this.pollGamepad();
    const mode = this.getEffectiveMode();

    if (this.uiBlocked || this.isTypingInInput()) {
      return {
        moveX: 0,
        moveY: 0,
        angle: this.aimAngle,
        attack: false,
        secondary: false,
        sprint: false,
        activeSlot: this.activeSlot,
      };
    }

    if (mode === 'gamepad' && gpState) {
      if (gpState.aimActive) {
        this.aimAngle = gpState.aimAngle;
      } else if (Math.hypot(gpState.moveX, gpState.moveY) > 0.22) {
        this.aimAngle = Math.atan2(gpState.moveY, gpState.moveX);
      }
      return {
        moveX: gpState.moveX,
        moveY: gpState.moveY,
        angle: this.aimAngle,
        attack: gpState.attack,
        secondary: gpState.secondary,
        sprint: gpState.sprint,
        activeSlot: this.activeSlot,
      };
    }

    if (mode === 'touch') {
      if (this.touchAimActive) {
        this.aimAngle = this.touchAimAngle;
      } else if (Math.hypot(this.touchMoveX, this.touchMoveY) > 0.18) {
        this.aimAngle = Math.atan2(this.touchMoveY, this.touchMoveX);
      }
      return {
        moveX: this.touchMoveX,
        moveY: this.touchMoveY,
        angle: this.aimAngle,
        attack: this.touchAttackHeld,
        secondary: this.touchShieldHeld,
        sprint: this.touchSprintHeld || Math.hypot(this.touchMoveX, this.touchMoveY) > 0.88,
        activeSlot: this.activeSlot,
      };
    }

    // Keyboard + Mouse
    let mx = 0;
    let my = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) my -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) my += 1;

    const dxAim = this.mouseScreenX - playerScreenX;
    const dyAim = this.mouseScreenY - playerScreenY;
    this.aimAngle = Math.atan2(dyAim, dxAim);
    const rawDist = Math.hypot(dxAim, dyAim) / Math.max(0.5, camZoom);
    const aimDist = Math.max(36, Math.min(185, rawDist));

    return {
      moveX: mx,
      moveY: my,
      angle: this.aimAngle,
      aimDist,
      attack: this.mouseDownLeft,
      secondary: this.mouseDownRight,
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      activeSlot: this.activeSlot,
    };
  }

  private pollGamepad(): {
    moveX: number;
    moveY: number;
    aimActive: boolean;
    aimAngle: number;
    attack: boolean;
    secondary: boolean;
    sprint: boolean;
  } | null {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    let gp: Gamepad | null = null;
    for (const p of pads) {
      if (p && p.connected) {
        gp = p;
        break;
      }
    }
    if (!gp) return null;

    const deadzone = 0.18;
    const lx = Math.abs(gp.axes[0] ?? 0) > deadzone ? gp.axes[0] : 0;
    const ly = Math.abs(gp.axes[1] ?? 0) > deadzone ? gp.axes[1] : 0;
    const rx = Math.abs(gp.axes[2] ?? 0) > deadzone ? gp.axes[2] : 0;
    const ry = Math.abs(gp.axes[3] ?? 0) > deadzone ? gp.axes[3] : 0;

    const btns = gp.buttons.map((b) => b.pressed || b.value > 0.45);
    const anyActivity =
      lx !== 0 || ly !== 0 || rx !== 0 || ry !== 0 || btns.some((pressed) => pressed);

    if (anyActivity) {
      this.setDetectedMode('gamepad');
    }

    const justPressed = (idx: number) => Boolean(btns[idx] && !this.prevGpButtons[idx]);

    if (justPressed(0)) this.callbacks.onSpacePressed?.(); // A / Cross -> Space / Elytra
    if (justPressed(2)) this.callbacks.onInteractPressed?.(); // X / Square -> Interact
    if (justPressed(3)) this.callbacks.onToggleInventory?.(); // Y / Triangle -> Craft/Inventory
    if (justPressed(1)) this.callbacks.onToggleBuild?.(); // B / Circle -> Build/Close
    if (justPressed(4)) this.setActiveSlot(this.activeSlot - 1); // LB
    if (justPressed(5)) this.setActiveSlot(this.activeSlot + 1); // RB
    if (justPressed(12)) this.callbacks.onSwapOffhand?.(); // D-Pad Up -> Swap Shield/Totem
    if (justPressed(14)) this.callbacks.onToggleMap?.(); // D-Pad Left -> Map
    if (justPressed(15)) this.callbacks.onToggleClan?.(); // D-Pad Right -> Clan
    if (justPressed(9)) this.callbacks.onEscape?.(); // Start -> Menu

    this.prevGpButtons = btns;

    const aimLen = Math.hypot(rx, ry);
    return {
      moveX: lx,
      moveY: ly,
      aimActive: aimLen > deadzone,
      aimAngle: Math.atan2(ry, rx),
      attack: Boolean(btns[7]), // RT
      secondary: Boolean(btns[6]), // LT (Shield)
      sprint: Boolean(btns[10]), // L3 Stick Click
    };
  }
}
