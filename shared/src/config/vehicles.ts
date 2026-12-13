import { z } from 'zod';

/**
 * How a kind of vehicle drives. Defaults only (admin-overridable like the
 * rest of the settings); server and client must use the same numbers or
 * prediction drifts. Arcade-realistic: grippy until you ask too much of the tyres or pull the
 * handbrake, then it slides (41.1).
 */
export const vehicleSpecSchema = z.object({
  /** Top speed forward / in reverse, m/s (20 m/s = 72 km/h, brisk for a city). */
  maxSpeed: z.number().positive(),
  reverseSpeed: z.number().positive(),
  /** Throttle and brake, m/s². */
  accel: z.number().positive(),
  brake: z.number().positive(),
  /** Slowing with no pedal pressed, m/s². */
  coast: z.number().positive(),
  /** Front-wheel angle at full lock (rad), how fast the wheels turn (rad/s), and what share of full lock is left at top speed. */
  maxSteer: z.number().positive(),
  steerSpeed: z.number().positive(),
  highSpeedSteer: z.number().min(0).max(1),
  /** Distance between the axles, m: with the wheel angle it sets the turning circle. */
  wheelBase: z.number().positive(),
  /** Collision footprint, m. */
  length: z.number().positive(),
  width: z.number().positive(),
  /** Share of speed kept (reversed) after driving into a wall. */
  bounce: z.number().min(0).max(1),
  /** Car mass, kg: a heavier car hurts more at the same speed (run-over damage). */
  mass: z.number().positive(),
  /** Sideways grip, m/s²: ask for more than this in a turn and the car slides. */
  grip: z.number().positive().default(34),
  /** The same with the handbrake on: far less, so the back steps out. */
  slideGrip: z.number().positive().default(9),
  /** Hit points of the car itself; at 0 it catches fire. */
  hp: z.number().positive().default(100),
  /** People it carries, the driver included. */
  seats: z.number().int().min(1).max(4).default(4),
  /** A hit harder than this (m/s lost) throws the rider off; 0 for anything with doors. */
  throwsRiderAt: z.number().min(0).default(0),
});

export type VehicleSpec = z.infer<typeof vehicleSpecSchema>;

export const VEHICLE_KINDS = ['sedan', 'sports', 'suv', 'motorbike'] as const;
export type VehicleKind = (typeof VEHICLE_KINDS)[number];

/** What a moving car does to a person it hits. Damage comes from speed and mass; a nudge does nothing. */
export const runOverSchema = z.object({
  /** Below this speed (m/s) a car only shoves people. */
  minSpeed: z.number().min(0).default(5),
  /** Hit points per m/s above `minSpeed`, per 1000 kg of car. */
  damagePerSpeed: z.number().min(0).default(5),
  /** A person can be hit again only after this many seconds (one pass is one hit, not one per tick). */
  hitCooldownSec: z.number().min(0).default(0.6),
  /** How far (m) from the car's body a person still counts as touched. */
  reach: z.number().min(0).default(0.35),
});

export type RunOverSettings = z.infer<typeof runOverSchema>;

/**
 * Traffic (Phase 29.2): cars that drive themselves along the city's streets, keeping to their
 * lane, stopping at red lights and for what is in front, and standing still for a while after a
 * crash. The server drives them (they are ordinary cars to every client); they only move while a
 * player is near, so they cost almost nothing.
 */
export const trafficSettingsSchema = z.object({
  /** Cars on the roads; 0 switches traffic off. */
  count: z.number().int().min(0).max(200).default(32),
  /** Speed on an open road (m/s; 8 is about 30 km/h). */
  cruiseSpeed: z.number().positive().max(25).default(8),
  /** Speed on the highway round the city (m/s). */
  highwaySpeed: z.number().positive().max(30).default(15),
  /** How hard they brake for lights and cars ahead (m/s²). */
  comfortBrake: z.number().positive().max(20).default(5),
  /** Seconds each direction of a junction has a green light, and the pause between them with all red. */
  greenSeconds: z.number().positive().max(120).default(12),
  clearSeconds: z.number().min(0).max(20).default(2),
  /** Seconds a car stands still after a crash before it moves on. */
  crashSeconds: z.number().min(0).max(120).default(6),
  /** Cars further than this (m) from every player stand still. */
  activeRange: z.number().positive().max(500).default(180),
});
export type TrafficSettings = z.infer<typeof trafficSettingsSchema>;

/** What hurts a car and what it does when it has had enough (41.4). The server decides all of it. */
export const carDamageSchema = z.object({
  /** Losing less speed than this (m/s) in a knock does nothing. */
  safeImpact: z.number().min(0).default(5),
  /** Car hit points per m/s lost beyond that. */
  perImpact: z.number().min(0).default(3.2),
  /** Share of a bullet's damage a car takes, and the share that reaches somebody sitting in it. */
  bulletShare: z.number().min(0).default(0.45),
  occupantShare: z.number().min(0).max(1).default(0.6),
  /** From catching fire to blowing up (s): time to get out. */
  burnSeconds: z.number().positive().default(5),
  /** The explosion: how far it reaches (m), what it does at the centre, and how hard it throws people. */
  blastRadius: z.number().positive().default(8),
  blastDamage: z.number().min(0).default(95),
  blastThrow: z.number().min(0).default(10),
  /** A wreck is replaced by a fresh car at its parking spot after this long (s). */
  wreckSeconds: z.number().positive().default(40),
});
export type CarDamageSettings = z.infer<typeof carDamageSchema>;

const MOTORBIKE: VehicleSpec = vehicleSpecSchema.parse({
  maxSpeed: 29,
  reverseSpeed: 3,
  accel: 12,
  brake: 20,
  coast: 2.5,
  maxSteer: 0.6,
  steerSpeed: 3.6,
  highSpeedSteer: 0.3,
  wheelBase: 1.5,
  length: 2.1,
  width: 0.8,
  bounce: 0.2,
  mass: 250,
  grip: 30,
  slideGrip: 11,
  hp: 45,
  seats: 2,
  throwsRiderAt: 9,
});

export const vehicleSettingsSchema = z.object({
  /** Crashes, bullets, fire and explosions (41.4). */
  damage: carDamageSchema.default(() => carDamageSchema.parse({})),
  /** Guns that can be fired from a car (41.6): what fits out of a window. */
  driveBy: z.array(z.string()).default(['pistol', 'smg']),
  /** How much wider shots go from a moving car. */
  driveBySpread: z.number().min(1).default(1.6),
  /** Jumping out above `exitMaxSpeed` hurts by this much per m/s over it (41.7). */
  bailDamage: z.number().min(0).default(2.5),
  /** The fastest (m/s) a car somebody is driving may go for them to be pulled out of it. */
  jackMaxSpeed: z.number().min(0).default(5),
  /** Cars that drive themselves along the streets (29.2). */
  traffic: trafficSettingsSchema.default(() => trafficSettingsSchema.parse({})),
  /** Run-over damage (12.3). */
  runOver: runOverSchema.default(() => runOverSchema.parse({})),
  /** How close to a car's side (m, from its footprint) a player must stand to get in. */
  enterRange: z.number().positive().default(1.6),
  /** Above this speed (m/s) getting out is jumping out: you are thrown and hurt. */
  exitMaxSpeed: z.number().positive().default(4),
  kinds: z
    .object({
      sedan: vehicleSpecSchema,
      sports: vehicleSpecSchema,
      suv: vehicleSpecSchema,
      // Added later (41.8): settings stored before it keep working.
      motorbike: vehicleSpecSchema.default(MOTORBIKE),
    })
    .default({
      sedan: {
        maxSpeed: 20,
        reverseSpeed: 6,
        accel: 7,
        brake: 16,
        coast: 2.5,
        maxSteer: 0.6,
        steerSpeed: 2.6,
        highSpeedSteer: 0.4,
        wheelBase: 2.4,
        length: 4.2,
        width: 1.8,
        bounce: 0.25,
        mass: 1400,
        grip: 34,
        slideGrip: 9,
        hp: 100,
        seats: 4,
        throwsRiderAt: 0,
      },
      sports: {
        maxSpeed: 26,
        reverseSpeed: 6,
        accel: 10,
        brake: 20,
        coast: 2.5,
        maxSteer: 0.55,
        steerSpeed: 3,
        highSpeedSteer: 0.35,
        wheelBase: 2.45,
        length: 4,
        width: 1.85,
        bounce: 0.25,
        mass: 1200,
        grip: 36,
        slideGrip: 10,
        hp: 85,
        seats: 2,
        throwsRiderAt: 0,
      },
      suv: {
        maxSpeed: 17,
        reverseSpeed: 5,
        accel: 6,
        brake: 14,
        coast: 2.5,
        maxSteer: 0.6,
        steerSpeed: 2.3,
        highSpeedSteer: 0.45,
        wheelBase: 2.55,
        length: 4.2,
        width: 2.1,
        bounce: 0.2,
        mass: 2000,
        grip: 32,
        slideGrip: 9,
        hp: 140,
        seats: 4,
        throwsRiderAt: 0,
      },
      motorbike: MOTORBIKE,
    }),
});

export type VehicleSettings = z.infer<typeof vehicleSettingsSchema>;
export const DEFAULT_VEHICLE_SETTINGS: VehicleSettings = vehicleSettingsSchema.parse({});
