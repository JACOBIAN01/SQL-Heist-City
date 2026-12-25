# City build tools

They turn free models and photographs into the small files the game loads from `client/public/`. Run one only when its input changes; they are not part of `npm run ci` and their dependencies are not installed by the repo:

```
cd tools/city && npm install
```

Downloads go into `inbox/` (git-ignored). What the city itself looks like is built in code (docs/frontend.md).

## Cars
```
node build-real-cars.mjs inbox/mint-cars ../../client/public/vehicles
ONLY=Taxi,Van node build-real-cars.mjs …   # just these two
```
Input: the models named in `docs/credits.md`, one `<name>.glb` each, from `https://mint.gg/free-3d-models/download/<name>` (CC0). They come as one closed skin with a colour, roughness and metal picture each; which part is what is worked out here. Output per car, about 420 KB:
- **`<id>.glb`:** `body`, `wheel_fl`, `wheel_fr` and `wheels_back` with their origins at the axles, and the whole car twice more, simpler, for further away (`middle`, `far`). It faces −z and stands on y = 0.
- **`<id>.webp`:** the colour (1024 px; paint is stored as grey, so the game can give it any colour), and below it two pictures of 512 px: roughness, metal and paint, then the normal (x, y) and the lamps. Glass is what is smoother than 0.09.
- **`cars.json`:** size, factory colour, wheel radius, the room behind the windows, triangles.

Wheels are found by their round outline. Windows are what is dark or very smooth above the belt line, evened out over both sides of the car. Lamps are outlined by hand in the `CARS` table at the top of the script: in the pictures many are missing or smeared.

## Interior furniture
```
node build-interior.mjs inbox/interior/Interior ../../client/public/interior/interior.glb
```
Input: the `Interior` folder of Quaternius' free **Ultimate House Interior** pack (CC0, OBJ + MTL, hand-downloaded into `inbox/interior/`). Output: `interior.glb` (64 pieces, ~26k triangles, ~415 KB) and `interior.json` (each piece's bounds, triangles and whether it has lamps). Used for the bank interiors (Phase 11); the game loads it only when a bank interior is drawn.
- **Pieces:** the ~60 listed in `PIECES` (columns, doors, windows, curtains, lights, chairs, couches, tables, drawers, shelves, plants, carpets, bins, washroom fittings). The pack's kitchens, beds and cutlery are left out.
- **Scale:** the pack is about twice life size, so pieces are halved (doors come out 2.1 m, chairs 0.9 m). A few get their own scale: tables 0.65 (desk height), carpets and the mirror 1, the chandelier 0.8.
- **Frame:** base at y = 0, centred on x and z, front facing +z (the pack's own convention, checked by eye in the preview). Ceiling lights hang from y = 0. Single doors keep their hinge at x = 0, so they can swing.
- **Colours and lamps:** `.mtl` colours are baked into the vertices (one material for everything). The `Light` material gets a `_GLOW` flag, so lamps shine at night like the cars' (`client/src/render/bakedColourMaterial.ts`).
- **Size:** no normals (flat-shaded), welded, positions quantised.

Preview: `http://localhost:5173/kit.html?set=interior` (or `&piece=Couch_Large1`).

## Surfaces (`build-surfaces.mjs`)
Walls, roofs, roads, pavements and the land (Phases 58 and 60). The script downloads what it needs from Poly Haven (CC0) into the inbox, then packs it:

```
node build-surfaces.mjs city inbox/surfaces ../../client/public/city/surfaces
node build-surfaces.mjs banks inbox/bank-surfaces ../../client/public/interior/surfaces
```

Out come, per surface, `<name>.webp` (colour) and `<name>-d.avif` (relief in red and green, roughness in blue), and `surfaces.json` with the layers in order and their size in metres. To add one: a line in `CITY` or `BANKS` in the script, the same name in `client/src/world/city/building/surfaces.ts` or `client/src/world/bank/bankPictures.ts`, and a mention in `docs/credits.md`.
