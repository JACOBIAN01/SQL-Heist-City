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
- **People and recorded idle, walk and runs:** [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox) (`Male_Adult_18`, `Male_Adult_12`, `Male_Adult_04`, `Female_Adult_07`, `Female_Adult_09`, `Female_Adult_13` as players; `Delivery_Male_01`, `Male_Adult_17`, `Female_Adult_03`, `Female_Adult_17` in the street; `Police_Male_06`, `Police_Male_02`, `Security_Male_01` as officer, SWAT and bank guard; `m_idle_breathe_01`, `m_walk_neutral_01`, `m_run_neutral_01`, `m_run_fast_01`), MIT licence, copyright (c) 2020 Microsoft. The licence text is beside the files: `client/public/characters/dressed/LICENSE.md`. Modified: rebuilt on our skeleton, simplified to 5–5.7k and 1.5k triangles, textures shrunk to WebP, strides retimed.
- **Rifle and sitting poses:** [Mesh2Motion](https://github.com/Mesh2Motion/mesh2motion-app) (`rifle-fire`, `driving`), CC0 1.0. Modified: one pose kept of each.

## City kit
[Downtown City MegaKit [Standard]](https://quaternius.itch.io/downtown-city-megakit) by Quaternius, CC0 1.0. Modified: 66 pieces kept, textures merged into a texture array, AO baked in. Design notes: `city-kit.md`; build steps: `tools/city/README.md`.

## Cars
Twenty models from [Mint](https://mint.gg/free-3d-models), CC0 1.0 (public domain; credit not required but given gladly): `silver-sedan-car`, `blue-hatchback-car`, `yellow-taxi-cab`, `black-and-white-police-car`, `red-sedan-car`, `gray-station-wagon`, `1990s-family-sedan`, `green-sedan-car`, `red-sports-car`, `yellow-sports-car`, `green-sports-car`, `1960s-fastback-coupe`, `orange-coupe-car`, `black-suv`, `red-suv`, `white-luxury-suv`, `blue-pickup-truck`, `white-delivery-van`, `orange-minivan`, `naked-street-motorcycle`. Modified: resized, simplified to about 19k triangles (and to 6k and 1.3k for further away), wheels split off, paint made recolourable, glass and lamps marked, textures shrunk to WebP. Build steps: `tools/city/README.md`.

## Walls, roofs and pavements
Twenty photographed surfaces from [Poly Haven](https://polyhaven.com/textures), CC0 1.0 (public domain; credit not required but given gladly): `red_brick`, `brick_wall_09`, `red_brick_03`, `painted_brick`, `marble_01`, `granite_tile`, `concrete_wall_008`, `concrete_wall_007`, `white_stucco`, `painted_plaster_wall`, `corrugated_iron`, `blue_metal_plate`, `painted_metal_shutter`, `weathered_planks`, `bitumen`, `gravel_concrete`, `asphalt_02`, `asphalt_04`, `concrete_pavement`, `pavement_03`. Modified: 1024 px, brightness evened out, those that get painted made colourless, relief and roughness packed into one picture. Build steps: `tools/city/README.md`.

## Interior furniture
**Ultimate House Interior** pack by [Quaternius](https://quaternius.com), CC0 1.0. Used for bank interiors (Phase 11). Modified: 64 pieces kept, halved to life size, colours baked into vertices, normals dropped. Build steps: `tools/city/README.md`.

## Sounds
None from outside: every sound is generated in code (`client/src/audio/synth.ts`) as a stand-in until recordings are chosen. Recordings added later get their source and licence listed here.
