/* Contracts between the room (src/view/room.ts) and the devices (src/view/devices.ts).
   The view reads rules state and controller timing; it never decides an outcome. */
import type * as THREE from 'three';
import type { DeviceId } from '../rules';

/**
 * One gambling device on the table, built from simple shapes in code.
 *
 * Placement: the room puts `root` at the centre of the felt. The device's origin is on the table
 * surface (y = 0), +y is up, the player sits toward +z. It must fit in a box about 0.5 m wide,
 * 0.4 m deep and 0.45 m tall (the camera frames that box; see DEVICE_FRAME below).
 *
 * The devices run themselves (brass arms, cups, cranks): no hands.
 *
 * Call order, every frame: the room calls tool() first, then round() or rest().
 *   - round() hides any tool prop and puts back whatever the tool moved (a turned machine, an open
 *     hatch, a subject hidden while the tool shows its own copy);
 *   - rest() leaves the tool as tool() set it;
 *   - tool(null, false) restores everything.
 * The room shows a finished tool (t = 1) only until the next round starts.
 */
export interface DeviceModel {
  readonly id: DeviceId;
  readonly root: THREE.Object3D;
  /** Meshes that count as "the device" when the player clicks or touches it to watch. */
  readonly pickables: THREE.Object3D[];
  /**
   * Pose during one round. `t` runs 0..1 over the round (1.2 s at normal speed, about 0.11 s when
   * fast-watching). The outcome must be plainly readable for t >= 2/3 and held until t = 1.
   * `cosmetic` and `hit` are from the rules (see cosmeticFor in src/rules/run.ts for each device's
   * meaning); the pose must agree with them exactly.
   */
  /**
   * `variant` is the round's index at this table. It may change how the device moves on the way
   * (arc, spin, turns) but never the face shown or where the device comes to rest, so rest() needs
   * no variant and a round's last frame matches rest() exactly.
   */
  round(t: number, cosmetic: number, hit: boolean, variant?: number): void;
  /** Resting pose between rounds, showing the last outcome, or a neutral pose when `last` is null. */
  rest(last: null | { cosmetic: number; hit: boolean }): void;
  /**
   * The device's tool in use. `t` runs 0..1 over 3 s; the tool prop appears, works, and from
   * t >= 0.6 holds a clear positive (suspicious) or negative (clean) pose. `t` = null hides the
   * tool prop; the room calls tool(null, false) when a case starts.
   */
  tool(t: number | null, positive: boolean): void;
  dispose(): void;
}

/** The box the camera frames when it looks at a device: centre and size in metres. */
export const DEVICE_FRAME = { centre: [0, 0.16, 0] as const, size: [0.5, 0.45, 0.4] as const };
