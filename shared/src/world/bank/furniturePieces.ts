/**
 * The furniture pieces a bank layout may place, with their life-size bounds
 * (m, in the piece's own frame: front facing +z, base at y = 0). The server
 * needs only these numbers (solid pieces become colliders). What each piece
 * looks like is the client's business (world/bank/furniture); a test there
 * keeps every piece as large as it is here, and none without a look.
 */
export interface FurniturePiece {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
  /** Hangs from the ceiling (lights) instead of standing on the floor. */
  readonly hangs?: boolean;
}

export const FURNITURE_PIECES = {
  Column_Round3: { min: [-0.35, 0, -0.368], max: [0.35, 2.714, 0.368] },
  Door_1: { min: [-0.868, 0, -0.105], max: [0, 2.094, 0.105] },
  Door_Double: { min: [-0.871, 0, -0.107], max: [0.871, 2.094, 0.107] },
  Light_Chandelier: { min: [-0.325, -0.415, -0.325], max: [0.325, 0, 0.325], hangs: true },
  Light_Desk: { min: [-0.075, 0, -0.136], max: [0.075, 0.344, 0.136] },
  Light_Small: { min: [-0.039, -0.053, -0.041], max: [0.039, 0, 0.041], hangs: true },
  Chair_2: { min: [-0.19, 0, -0.206], max: [0.19, 0.845, 0.206] },
  Chair_3: { min: [-0.19, 0, -0.209], max: [0.19, 0.847, 0.209] },
  Couch_Large1: { min: [-1.369, 0, -0.498], max: [1.369, 1.053, 0.498] },
  Couch_Medium1: { min: [-1.172, 0, -0.551], max: [1.172, 0.955, 0.551] },
  Table_RoundLarge: { min: [-1.207, 0, -0.631], max: [1.207, 0.729, 0.631] },
  Table_RoundSmall: { min: [-0.631, 0, -0.631], max: [0.631, 0.746, 0.631] },
  Drawer_2: { min: [-1.009, 0, -0.28], max: [1.009, 0.652, 0.28] },
  Drawer_3: { min: [-1.038, 0, -0.334], max: [1.038, 0.789, 0.334] },
  Bookshelf: { min: [-0.58, 0, -0.189], max: [0.58, 2.219, 0.189] },
  Shelf_Large: { min: [-0.845, 0, -0.189], max: [0.845, 2.219, 0.189] },
  Houseplant_6: { min: [-0.26, 0, -0.263], max: [0.26, 0.479, 0.263] },
  Houseplant_8: { min: [-0.129, 0, -0.129], max: [0.129, 0.778, 0.129] },
  Carpet_1: { min: [-1.066, 0, -1.547], max: [1.066, 0.037, 1.547] },
  Carpet_Round: { min: [-1.246, 0, -1.266], max: [1.246, 0.016, 1.266] },
  Trashcan_Cylindric: { min: [-0.189, 0, -0.189], max: [0.189, 0.537, 0.189] },
} as const satisfies Readonly<Record<string, FurniturePiece>>;

export type FurniturePieceId = keyof typeof FURNITURE_PIECES;

export const isFurniturePiece = (id: string): id is FurniturePieceId => id in FURNITURE_PIECES;
