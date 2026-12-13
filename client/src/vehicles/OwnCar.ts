import type {
  GameMap,
  InputCommand,
  VehicleSettings,
  VehicleSpec,
  VehicleState,
  VehicleWire,
} from '@heist/shared';
import { PredictedVehicle } from './PredictedVehicle';
import type { RemoteVehicles } from './RemoteVehicles';

/**
 * The car you are in. At the wheel it is predicted from your own input; in another seat it is
 * simply the car as everyone sees it.
 */
export class OwnCar {
  private id = 0;
  private predicted: PredictedVehicle | undefined;

  constructor(
    private readonly vehicles: RemoteVehicles,
    private readonly settings: VehicleSettings,
    private map: GameMap,
    private readonly myId: () => number,
    /** Your car hit something, losing this much speed (m/s). */
    private readonly onImpact: (lost: number) => void = () => {},
  ) {}

  setMap(map: GameMap): void {
    this.map = map;
    this.predicted?.setMap(map);
  }

  /** In a car at all, in whichever seat. */
  get aboard(): boolean {
    return this.id !== 0 && this.wire !== undefined;
  }

  get driving(): boolean {
    return this.predicted !== undefined;
  }

  get carId(): number {
    return this.id;
  }

  /** The car as the server last sent it. */
  get wire(): VehicleWire | undefined {
    return this.id ? this.vehicles.latest(this.id) : undefined;
  }

  get spec(): VehicleSpec | undefined {
    const { wire } = this;
    return wire && this.settings.kinds[wire.kind];
  }

  /** Where the car is now: your prediction of it, or the newest from the server. */
  get state(): VehicleState | undefined {
    return this.predicted?.state ?? this.wire;
  }

  /** Each snapshot: which car the server says you are in, and the last command it applied. */
  sync(id: number, ackSeq: number): void {
    this.id = id;
    const { wire } = this;
    const model = this.vehicles.modelOf(id);
    if (!wire || !model || wire.driver !== this.myId()) {
      this.predicted = undefined;
      this.vehicles.ownId = 0;
      return;
    }
    this.vehicles.ownId = id;
    if (this.predicted?.id === id) this.predicted.reconcile(wire, ackSeq);
    else
      this.predicted = new PredictedVehicle(
        id,
        model,
        this.map,
        this.settings.kinds[wire.kind],
        wire,
      );
  }

  predict(command: InputCommand): void {
    const lost = this.predicted?.predict(command) ?? 0;
    if (lost > 0) this.onImpact(lost);
  }

  /** Draws it (when predicted) and returns where it is drawn. Call after RemoteVehicles.update. */
  draw(alpha: number, dtSeconds: number): VehicleState | undefined {
    if (!this.aboard) return undefined;
    if (!this.predicted) return this.vehicles.drawnState(this.id);
    const at = this.predicted.draw(alpha, dtSeconds);
    this.vehicles.placeOwn(at);
    return at;
  }
}
