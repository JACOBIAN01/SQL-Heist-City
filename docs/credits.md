# Credits

## Icons
Weapon, heal, ammo, vault and cash icons come from [game-icons.net](https://game-icons.net), licensed [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Modified: background removed, fill set to `currentColor` so the game can tint them. The planning (clipboard) icon `plan.svg` is drawn for this project (no licence needed).

| Icon | Author | Original |
|---|---|---|
| Small heal | Lorc | bandage-roll |
| Medium heal, SMG, vault | Delapouite | first-aid-kit, uzi, strongbox |
| Full heal | Sbed | health-increase |
| Ammo | Sbed | ammo-box |
| Pistol | John Colburn | pistol-gun |
| Shotgun | Delapouite | sawed-off-shotgun |
| Rifle, sniper | Skoll | ak47, winchester-rifle |
| Cash (fallback) | Lorc | cash |

Files live in `client/src/ui/icons/svg/`.

## Fonts
[Oswald](https://github.com/googlefonts/OswaldFont), copyright 2016 The Oswald Project Authors, licensed under the [SIL Open Font License 1.1](https://openfontlicense.org). Used for the game's headings, labels and numbers (Phase 39). Bundled unmodified as the Google Fonts latin and latin-ext WOFF2 subsets in `client/src/ui/style/fonts/`, with the licence text beside them (`OFL.txt`). The admin console uses the system font only.

## Characters and animations
### The moves, and the plain figures
Most of the animations, and the plain man and woman who stand in when the people below cannot be loaded, are from [Quaternius](https://quaternius.com), released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) (public domain; credit not required but given gladly):
- **Universal Base Characters** (Superhero male and female, hairstyles)
- **Universal Animation Library** (idle, walk, jog, sprint, crouch, jump, death, hit, pistol clips)

Modified: simplified to ~5k triangles, body split into recolourable skin/shirt/trousers/shoes parts, textures shrunk to WebP, 13 clips kept. Build steps: `tools/characters/README.md`.

### The people in real clothes
- **People and recorded idle, walk and runs:** [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox) (`Male_Adult_18`, `Male_Adult_12`, `Male_Adult_04`, `Female_Adult_07`, `Female_Adult_09`, `Female_Adult_13` as players; 23 more in the street, listed in `tools/characters/README.md`; `Police_Male_06`, `Police_Male_02`, `Security_Male_01` as officer, SWAT and bank guard; `m_idle_breathe_01`, `m_walk_neutral_01`, `m_run_neutral_01`, `m_run_fast_01`, and for the street 23 more moves by a man and a woman each, listed in `tools/characters/street-clips.mjs`), MIT licence, copyright (c) 2020 Microsoft. The licence text is beside the files: `client/public/characters/dressed/LICENSE.md` and `client/public/characters/street/LICENSE.md`. Modified: rebuilt on our skeleton, simplified to 5–6k and 1.5k triangles, textures shrunk to WebP, strides retimed.
- **Rifle and sitting poses:** [Mesh2Motion](https://github.com/Mesh2Motion/mesh2motion-app) (`rifle-fire`, `driving`), CC0 1.0. Modified: one pose kept of each.

### Guns
The pistol and the sniper rifle are [Service Pistol](https://polyhaven.com/a/service_pistol) and [Bolt Action Rifle 7.62](https://polyhaven.com/a/bolt_action_rifle_7_62) by Poly Haven, CC0 1.0. Modified: loose parts joined, simplified to 5k and 9k triangles, textures shrunk to WebP. The other three are made in code.

## Cars
Twenty models from [Mint](https://mint.gg/free-3d-models), CC0 1.0 (public domain; credit not required but given gladly): `silver-sedan-car`, `blue-hatchback-car`, `yellow-taxi-cab`, `black-and-white-police-car`, `red-sedan-car`, `gray-station-wagon`, `1990s-family-sedan`, `green-sedan-car`, `red-sports-car`, `yellow-sports-car`, `green-sports-car`, `1960s-fastback-coupe`, `orange-coupe-car`, `black-suv`, `red-suv`, `white-luxury-suv`, `blue-pickup-truck`, `white-delivery-van`, `orange-minivan`, `naked-street-motorcycle`. Modified: resized, simplified to about 19k triangles (and to 6k and 1.3k for further away), wheels split off, paint made recolourable, glass and lamps marked, textures shrunk to WebP. Build steps: `tools/city/README.md`.

## Walls, roofs, pavements and land
Twenty-four photographed surfaces from [Poly Haven](https://polyhaven.com/textures), CC0 1.0 (public domain; credit not required but given gladly): `red_brick`, `brick_wall_09`, `red_brick_03`, `painted_brick`, `marble_01`, `granite_tile`, `concrete_wall_008`, `concrete_wall_007`, `white_stucco`, `painted_plaster_wall`, `corrugated_iron`, `blue_metal_plate`, `painted_metal_shutter`, `weathered_planks`, `bitumen`, `gravel_concrete`, `asphalt_02`, `asphalt_04`, `concrete_pavement`, `pavement_03`, `aerial_grass_rock`, `grass_path_2`, `sand_01`, `rock_face_03`. Modified: 1024 px, brightness evened out, those that get painted made colourless, relief and roughness packed into one picture. Build steps: `tools/city/README.md`.

Inside the banks, thirteen more, all CC0 1.0: from [ambientCG](https://ambientcg.com) `Marble012`, `Marble014`, `Marble009`, `Marble016`, `Travertine009`, `Granite005A`, `Carpet012`, `Metal009`; from Poly Haven `herringbone_parquet`, `rosewood_veneer1`, `smoked_walnut_veneer`, `brown_leather`, `painted_plaster_wall`. Modified in the same way.

## Interior furniture
Sofas, chairs, plants, clocks, pictures, cameras, pens and notebooks in the banks are models by [Poly Haven](https://polyhaven.com), CC0 1.0: `sofa_02`, `sofa_03`, `dining_chair_02`, `potted_plant_01`, `potted_plant_02`, `wall_clock`, `vintage_grandfather_clock_01`, `security_camera_01`, `binder_notebook`, `stationery_supplies`, `fancy_picture_frame_01`, `fancy_picture_frame_02`, `hanging_picture_frame_02`, `hanging_picture_frame_03`. Modified: fewer triangles, smaller pictures, panes of glass removed, packed into one file (`tools/city/README.md`). Desks, shelves, tables, doors, columns, rugs and lamps are built in code.

## Sounds
None from outside: every sound is generated in code (`client/src/audio/synth.ts`) as a stand-in until recordings are chosen. Recordings added later get their source and licence listed here.
