import { CAR_EYE_HEIGHT, type VehicleSpec, type VehicleState } from '@heist/shared';
import type { CameraRig } from '../render/CameraRig';
import { followAngle } from './PredictedVehicle';

/** The view it settles back to: a little above and behind. */
const REST_PITCH = -0.18;
/** Looking around is left alone this long (s) after the mouse last moved, then the view swings back. */
const FREE_LOOK_SECONDS = 1.4;
/** How fast it swings back behind the car (1/s), and how fast it keeps up once there. */
const RETURN_RATE = 3;
const FOLLOW_RATE = 5;
/** Below this speed (m/s) the car is not going anywhere, so the view stays where it was put. */
const FOLLOW_FROM = 1.5;
/** Distance behind the car (m): standing, and how much further back at top speed. */
const NEAR = 6.6;
const FURTHER = 2.2;

/** Where the player looks; the mouse turns it too. */
export interface Look {
  readonly currentYaw: number;
  readonly currentPitch: number;
  setLook(yaw: number, pitch: number): void;
}

/**
 * The camera behind a car (41.2). It is the player's own look: the mouse turns it freely and shots
 * go where it points; left alone, it swings round behind the car and follows. Faster is further
 * back (and, through CameraFeel, wider).
 */
export class ChaseCamera {
  private idle = 0;
  private yaw = 0;
  private pitch = 0;
  private aboard = false;

  constructor(
    private readonly rig: CameraRig,
    private readonly look: Look,
  ) {}

  /** Back on foot: the next car starts behind it again. */
  leave(): void {
    this.aboard = false;
  }

  /** `busy` while shooting or aiming from the car: the view stays on the target. */
  update(
    car: Pick<VehicleState, 'x' | 'y' | 'z' | 'yaw' | 'speed'>,
    spec: VehicleSpec,
    busy: boolean,
    dtSeconds: number,
  ): void {
    const { look } = this;
    if (!this.aboard) {
      this.aboard = true;
      this.idle = Infinity;
      look.setLook(car.yaw, REST_PITCH);
    } else if (busy || look.currentYaw !== this.yaw || look.currentPitch !== this.pitch)
      this.idle = 0;
    else this.idle += dtSeconds;
    if (this.idle > FREE_LOOK_SECONDS && Math.abs(car.speed) > FOLLOW_FROM) {
      const settled = this.idle > FREE_LOOK_SECONDS * 2;
      const rate = settled ? FOLLOW_RATE : RETURN_RATE;
      look.setLook(
        followAngle(look.currentYaw, car.yaw, dtSeconds, rate),
        followAngle(look.currentPitch, REST_PITCH, dtSeconds, rate),
      );
    }
    this.yaw = look.currentYaw;
    this.pitch = look.currentPitch;
    const pace = Math.min(1, Math.abs(car.speed) / spec.maxSpeed);
    this.rig.setDistance(NEAR + FURTHER * pace);
    this.rig.update(car.x, car.y, car.z, this.yaw, this.pitch, dtSeconds);
  }
}

export const CHASE_RIG = { distance: NEAR, shoulder: 0, pivotHeight: CAR_EYE_HEIGHT } as const;
