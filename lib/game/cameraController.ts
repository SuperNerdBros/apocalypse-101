import * as THREE from 'three';

export interface TacticalCameraConfig {
  minDistance: number;
  maxDistance: number;
  minPitch: number;
  maxPitch: number;
  boundsMinX: number;
  boundsMaxX: number;
  boundsMinZ: number;
  boundsMaxZ: number;
}

export interface DirectTargetInfo {
  position: THREE.Vector3;
  isVehicle: boolean;
  isGunship: boolean;
  aimWorld: THREE.Vector3;
}

const DEFAULT_CONFIG: TacticalCameraConfig = {
  minDistance: 11,
  maxDistance: 58,
  minPitch: 0.26,
  maxPitch: 1.32,
  boundsMinX: -32,
  boundsMaxX: 32,
  boundsMinZ: -28,
  boundsMaxZ: 34,
};

// Reusable scratch vectors to guarantee zero GC allocations inside the frame loop
const _desiredPos = new THREE.Vector3();
const _desiredLookAt = new THREE.Vector3();
const _right = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _aimOffset = new THREE.Vector3();

/**
 * Encapsulated, frame-rate independent camera controller supporting:
 * - Tactical RTS mode: 1:1 screen-scaled drag panning, dual-axis orbit (yaw + pitch),
 *   multiplicative zoom-to-cursor, WASD/Q/E navigation, focus-on-point, and smooth reset.
 * - Direct Control mode: smooth over-the-shoulder chase camera with full mouse orbit
 *   (yaw + pitch), scroll zoom, Q/E rotation, and subtle aim-lead framing.
 */
export class TacticalCameraController {
  private readonly cfg: TacticalCameraConfig;

  // Tactical target vs smoothed state
  private focusTarget = new THREE.Vector3(0, 0, 2);
  private focusCurrent = new THREE.Vector3(0, 0, 2);
  private yawTarget = 0;
  private yawCurrent = 0;
  private pitchTarget = 0.72;
  private pitchCurrent = 0.72;
  private distanceTarget = 30;
  private distanceCurrent = 30;

  // Direct Control target vs smoothed state
  private directYawTarget = 0;
  private directYawCurrent = 0;
  private directPitchTarget = 0.42;
  private directPitchCurrent = 0.42;
  private directZoomTarget = 1.0;
  private directZoomCurrent = 1.0;

  // Shared smoothed camera position & look-at for seamless mode transitions
  private lookAtCurrent = new THREE.Vector3(0, 0.5, 2);
  private initialized = false;
  private shakeIntensity = 0;

  constructor(config?: Partial<TacticalCameraConfig>) {
    this.cfg = { ...DEFAULT_CONFIG, ...config };
  }

  public resetTactical(snap = false): void {
    this.focusTarget.set(0, 0, 2);
    this.yawTarget = 0;
    this.pitchTarget = 0.72;
    this.distanceTarget = 30;
    if (snap) {
      this.focusCurrent.copy(this.focusTarget);
      this.yawCurrent = this.yawTarget;
      this.pitchCurrent = this.pitchTarget;
      this.distanceCurrent = this.distanceTarget;
      this.lookAtCurrent.set(0, 0.5, 2);
      this.initialized = false;
    }
  }

  public resetDirect(): void {
    this.directYawTarget = this.yawTarget;
    this.directPitchTarget = 0.42;
    this.directZoomTarget = 1.0;
  }

  public syncDirectFromTactical(): void {
    this.directYawTarget = this.yawCurrent;
    this.directYawCurrent = this.yawCurrent;
    this.directPitchTarget = 0.42;
    this.directZoomTarget = 1.0;
  }

  public syncTacticalFromDirect(unitPos: THREE.Vector3): void {
    this.focusTarget.set(
      THREE.MathUtils.clamp(unitPos.x, this.cfg.boundsMinX, this.cfg.boundsMaxX),
      0,
      THREE.MathUtils.clamp(unitPos.z, this.cfg.boundsMinZ, this.cfg.boundsMaxZ)
    );
    this.yawTarget = this.directYawCurrent;
  }

  public focusOnPoint(x: number, z: number, optionalDistance?: number): void {
    this.focusTarget.set(
      THREE.MathUtils.clamp(x, this.cfg.boundsMinX, this.cfg.boundsMaxX),
      0,
      THREE.MathUtils.clamp(z, this.cfg.boundsMinZ, this.cfg.boundsMaxZ)
    );
    if (optionalDistance !== undefined) {
      this.distanceTarget = THREE.MathUtils.clamp(
        optionalDistance,
        this.cfg.minDistance,
        this.cfg.maxDistance
      );
    }
  }

  public addShake(amount: number): void {
    this.shakeIntensity = Math.min(1.15, Math.max(this.shakeIntensity, amount));
  }

  public getActiveYaw(isDirect: boolean): number {
    return isDirect ? this.directYawCurrent : this.yawCurrent;
  }

  public getTacticalDistance(): number {
    return this.distanceCurrent;
  }

  /**
   * 1:1 screen-scaled world panning so dragged terrain tracks directly beneath the cursor.
   */
  public panByPixels(
    dx: number,
    dy: number,
    viewportHeight: number,
    fovDeg: number
  ): void {
    const h = Math.max(viewportHeight, 240);
    const fovRad = THREE.MathUtils.degToRad(fovDeg);
    const worldUnitsPerPixel =
      (2 * this.distanceCurrent * Math.tan(fovRad * 0.5)) / h;
    // Compensate vertical drag speed for grazing pitch angles without exploding at horizon
    const pitchComp = 1 / Math.max(0.42, Math.sin(this.pitchCurrent));

    const cos = Math.cos(this.yawCurrent);
    const sin = Math.sin(this.yawCurrent);
    _right.set(cos, 0, -sin);
    _forward.set(-sin, 0, -cos);

    const moveRight = -dx * worldUnitsPerPixel * 1.05;
    const moveForward = dy * worldUnitsPerPixel * pitchComp * 0.92;

    this.focusTarget.x = THREE.MathUtils.clamp(
      this.focusTarget.x + _right.x * moveRight + _forward.x * moveForward,
      this.cfg.boundsMinX,
      this.cfg.boundsMaxX
    );
    this.focusTarget.z = THREE.MathUtils.clamp(
      this.focusTarget.z + _right.z * moveRight + _forward.z * moveForward,
      this.cfg.boundsMinZ,
      this.cfg.boundsMaxZ
    );
  }

  /**
   * Keyboard camera panning in Tactical mode (WASD / Arrow keys).
   */
  public panByAxis(axisX: number, axisZ: number, dt: number): void {
    if (axisX === 0 && axisZ === 0) return;
    const len = Math.hypot(axisX, axisZ);
    const nx = axisX / len;
    const nz = axisZ / len;
    const panSpeed = Math.max(16, this.distanceCurrent * 0.96);

    const cos = Math.cos(this.yawCurrent);
    const sin = Math.sin(this.yawCurrent);
    this.focusTarget.x = THREE.MathUtils.clamp(
      this.focusTarget.x + (nx * cos + nz * sin) * panSpeed * dt,
      this.cfg.boundsMinX,
      this.cfg.boundsMaxX
    );
    this.focusTarget.z = THREE.MathUtils.clamp(
      this.focusTarget.z + (-nx * sin + nz * cos) * panSpeed * dt,
      this.cfg.boundsMinZ,
      this.cfg.boundsMaxZ
    );
  }

  /**
   * Dual-axis mouse orbit (yaw + pitch) for both Tactical and Direct Control modes.
   */
  public orbitByPixels(dx: number, dy: number, isDirect: boolean): void {
    const yawSens = isDirect ? 0.0052 : 0.0056;
    const pitchSens = isDirect ? 0.004 : 0.0046;

    if (isDirect) {
      this.directYawTarget -= dx * yawSens;
      this.directPitchTarget = THREE.MathUtils.clamp(
        this.directPitchTarget + dy * pitchSens,
        0.2,
        0.86
      );
    } else {
      this.yawTarget -= dx * yawSens;
      this.pitchTarget = THREE.MathUtils.clamp(
        this.pitchTarget + dy * pitchSens,
        this.cfg.minPitch,
        this.cfg.maxPitch
      );
    }
  }

  public rotateYawByKeyboard(dir: number, dt: number, isDirect: boolean): void {
    const speed = 1.65;
    if (isDirect) {
      this.directYawTarget += dir * speed * dt;
    } else {
      this.yawTarget += dir * speed * dt;
    }
  }

  /**
   * Multiplicative wheel zoom with smooth cursor-pull in Tactical mode and shoulder distance in Direct mode.
   */
  public zoomByWheel(
    deltaY: number,
    isDirect: boolean,
    cursorWorld?: THREE.Vector3 | null
  ): void {
    // Normalize large mouse wheel notches vs fine trackpad deltas
    const clampedDelta = THREE.MathUtils.clamp(deltaY, -160, 160);

    if (isDirect) {
      const factor = Math.exp(clampedDelta * 0.0014);
      this.directZoomTarget = THREE.MathUtils.clamp(
        this.directZoomTarget * factor,
        0.65,
        1.65
      );
      return;
    }

    const prevDist = this.distanceTarget;
    const factor = Math.exp(clampedDelta * 0.00125);
    const nextDist = THREE.MathUtils.clamp(
      prevDist * factor,
      this.cfg.minDistance,
      this.cfg.maxDistance
    );
    this.distanceTarget = nextDist;

    // When zooming IN, gently steer focus toward the hovered ground point (standard RTS feel)
    if (cursorWorld && nextDist < prevDist - 0.05) {
      const zoomFraction = THREE.MathUtils.clamp((prevDist - nextDist) / prevDist, 0, 0.35);
      const pull = zoomFraction * 0.72;
      this.focusTarget.x = THREE.MathUtils.clamp(
        THREE.MathUtils.lerp(this.focusTarget.x, cursorWorld.x, pull),
        this.cfg.boundsMinX,
        this.cfg.boundsMaxX
      );
      this.focusTarget.z = THREE.MathUtils.clamp(
        THREE.MathUtils.lerp(this.focusTarget.z, cursorWorld.z, pull),
        this.cfg.boundsMinZ,
        this.cfg.boundsMaxZ
      );
    }
  }

  public zoomStep(stepSign: number, isDirect: boolean): void {
    this.zoomByWheel(stepSign * 95, isDirect, null);
  }

  /**
   * Advances camera kinematics with unscaled real-time `dt` so controls remain snappy
   * even when Tactical Slow-Mo is active.
   */
  public update(
    camera: THREE.PerspectiveCamera,
    dt: number,
    isDirect: boolean,
    directTarget: DirectTargetInfo | null
  ): void {
    if (this.shakeIntensity > 0) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.5);
    }

    if (isDirect && directTarget) {
      this.directYawCurrent = THREE.MathUtils.damp(
        this.directYawCurrent,
        this.directYawTarget,
        13,
        dt
      );
      this.directPitchCurrent = THREE.MathUtils.damp(
        this.directPitchCurrent,
        this.directPitchTarget,
        13,
        dt
      );
      this.directZoomCurrent = THREE.MathUtils.damp(
        this.directZoomCurrent,
        this.directZoomTarget,
        11,
        dt
      );

      const baseRadius = directTarget.isGunship
        ? 17.5
        : directTarget.isVehicle
        ? 12.8
        : 9.2;
      const radius = baseRadius * this.directZoomCurrent;

      // Subtle forward aim-lead so the player sees more battlefield toward the cursor
      _aimOffset.set(
        directTarget.aimWorld.x - directTarget.position.x,
        0,
        directTarget.aimWorld.z - directTarget.position.z
      );
      const aimLen = _aimOffset.length();
      if (aimLen > 0.001) {
        const leadAmt = Math.min(2.8, aimLen * 0.14);
        _aimOffset.multiplyScalar(leadAmt / aimLen);
      } else {
        _aimOffset.set(0, 0, 0);
      }

      const lookY = directTarget.isGunship ? directTarget.position.y - 1.2 : directTarget.position.y + 1.25;
      _desiredLookAt.set(
        directTarget.position.x + _aimOffset.x,
        lookY,
        directTarget.position.z + _aimOffset.z
      );

      const horiz = Math.cos(this.directPitchCurrent) * radius;
      const vert = Math.sin(this.directPitchCurrent) * radius;
      _desiredPos.set(
        directTarget.position.x + Math.sin(this.directYawCurrent) * horiz + _aimOffset.x * 0.45,
        Math.max(2.4, directTarget.position.y + 1.6 + vert),
        directTarget.position.z + Math.cos(this.directYawCurrent) * horiz + _aimOffset.z * 0.45
      );

      if (!this.initialized) {
        camera.position.copy(_desiredPos);
        this.lookAtCurrent.copy(_desiredLookAt);
        this.initialized = true;
      } else {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _desiredPos.x, 10.5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _desiredPos.y, 10.5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _desiredPos.z, 10.5, dt);
        this.lookAtCurrent.x = THREE.MathUtils.damp(this.lookAtCurrent.x, _desiredLookAt.x, 12, dt);
        this.lookAtCurrent.y = THREE.MathUtils.damp(this.lookAtCurrent.y, _desiredLookAt.y, 12, dt);
        this.lookAtCurrent.z = THREE.MathUtils.damp(this.lookAtCurrent.z, _desiredLookAt.z, 12, dt);
      }

      this.applyShakeAndLookAt(camera);
      return;
    }

    // Tactical RTS mode smooth damping
    this.focusCurrent.x = THREE.MathUtils.damp(this.focusCurrent.x, this.focusTarget.x, 12, dt);
    this.focusCurrent.z = THREE.MathUtils.damp(this.focusCurrent.z, this.focusTarget.z, 12, dt);
    this.yawCurrent = THREE.MathUtils.damp(this.yawCurrent, this.yawTarget, 12, dt);
    this.pitchCurrent = THREE.MathUtils.damp(this.pitchCurrent, this.pitchTarget, 12, dt);
    this.distanceCurrent = THREE.MathUtils.damp(
      this.distanceCurrent,
      this.distanceTarget,
      10.5,
      dt
    );

    const horiz = Math.cos(this.pitchCurrent) * this.distanceCurrent;
    const vert = Math.sin(this.pitchCurrent) * this.distanceCurrent;
    _desiredPos.set(
      this.focusCurrent.x + Math.sin(this.yawCurrent) * horiz,
      Math.max(2.6, vert),
      this.focusCurrent.z + Math.cos(this.yawCurrent) * horiz
    );
    _desiredLookAt.set(this.focusCurrent.x, 0.5, this.focusCurrent.z);

    if (!this.initialized) {
      camera.position.copy(_desiredPos);
      this.lookAtCurrent.copy(_desiredLookAt);
      this.initialized = true;
    } else {
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _desiredPos.x, 12, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _desiredPos.y, 12, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _desiredPos.z, 12, dt);
      this.lookAtCurrent.x = THREE.MathUtils.damp(this.lookAtCurrent.x, _desiredLookAt.x, 12, dt);
      this.lookAtCurrent.y = THREE.MathUtils.damp(this.lookAtCurrent.y, _desiredLookAt.y, 12, dt);
      this.lookAtCurrent.z = THREE.MathUtils.damp(this.lookAtCurrent.z, _desiredLookAt.z, 12, dt);
    }

    this.applyShakeAndLookAt(camera);
  }

  private applyShakeAndLookAt(camera: THREE.PerspectiveCamera): void {
    if (this.shakeIntensity > 0) {
      camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      camera.position.y += (Math.random() - 0.5) * this.shakeIntensity;
    }
    camera.lookAt(this.lookAtCurrent);
  }
}
