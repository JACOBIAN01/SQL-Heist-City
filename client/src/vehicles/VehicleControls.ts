import type {
  JsonClientMessage,
  JsonServerMessage,
  VehicleDenial,
  VehicleReply,
} from '@heist/shared';
import { JsonRpc } from '../net/JsonRpc';
import type { RemoteVehicles } from './RemoteVehicles';

const DENIAL_TEXT: Readonly<Record<VehicleDenial, string>> = {
  unknown_vehicle: 'That car is gone',
  too_far: 'Get closer to the car',
  taken: 'That car is full',
  dead: 'Not while you are down',
  already_driving: 'You are already in a car',
  not_driving: 'You are not in a car',
  too_fast: 'It is going too fast',
  no_room: 'No room to get out here',
};

export interface VehicleControlsView {
  setPrompt(text: string | undefined): void;
  toast(text: string): void;
}

export interface VehicleControlsDeps {
  readonly send: (message: JsonClientMessage) => void;
  readonly view: VehicleControlsView;
  readonly vehicles: RemoteVehicles;
  /** Whether a player is in your squad (you ride along with them instead of pulling them out). */
  readonly isMate?: (id: number) => boolean;
}

const PROMPT = { in: 'get in', along: 'ride along', steal: 'take the car' } as const;

/**
 * F near a car gets in (or takes it, or rides along with a squad-mate); F in a car gets out, or
 * jumps when it is moving. The client offers, the server decides.
 */
export class VehicleControls {
  private readonly rpc: JsonRpc<Extract<JsonClientMessage, { t: 'vehicle' }>, VehicleReply>;
  private target: number | undefined;
  private driving = false;
  private shown: string | undefined;
  private busy = false;

  constructor(private readonly deps: VehicleControlsDeps) {
    this.rpc = new JsonRpc((m) => deps.send(m), 5_000);
  }

  /**
   * Call each frame. `blocked` while something else owns the prompt (a bank
   * anchor in reach); the car prompt then waits and comes back afterwards.
   */
  update(x: number, z: number, driving: boolean, enabled: boolean, blocked: boolean): void {
    this.driving = driving;
    const near =
      enabled && !driving ? this.deps.vehicles.carNear(x, z, this.deps.isMate) : undefined;
    this.target = near?.car.id;
    if (blocked && !driving) {
      this.shown = undefined;
      return;
    }
    // How to get out is the coach's to say, once: a driver needs the view.
    const text = enabled && !driving ? near && PROMPT[near.how] : undefined;
    if (text === this.shown) return;
    // Only clear a prompt we put up ourselves.
    if (text !== undefined || this.shown !== undefined) this.deps.view.setPrompt(text);
    this.shown = text;
  }

  /** Whether F has something to do for a car right now. */
  get available(): boolean {
    return this.driving || this.target !== undefined;
  }

  /** The player pressed F. */
  async use(): Promise<void> {
    if (this.busy || !this.available) return;
    const vehicle = this.target;
    const exiting = this.driving;
    this.busy = true;
    try {
      const reply = await this.rpc.call('vehicle_result', (ref) =>
        exiting
          ? { t: 'vehicle', ref, action: 'exit' }
          : { t: 'vehicle', ref, action: 'enter', vehicle: vehicle ?? 0 },
      );
      if (!reply.ok) this.deps.view.toast(DENIAL_TEXT[reply.reason ?? 'unknown_vehicle']);
    } catch {
      this.deps.view.toast('No answer from the server');
    } finally {
      this.busy = false;
    }
  }

  /** Feed JSON from the server; true if it was a car reply. */
  handle(message: JsonServerMessage): boolean {
    if (message.t !== 'vehicle_result') return false;
    this.rpc.handle(message);
    return true;
  }
}
