# Character asset build

Builds the small, game-ready files in `client/public/characters/`: first the plain figures (they stand in when the people cannot be loaded) and the shared moves, from the free [Quaternius](https://quaternius.com) CC0 packs; then the people in real clothes, below. Run it only when the characters change; it is not part of `npm run ci` and its dependencies are not installed by the repo.

Inputs (free downloads, CC0):
- **Universal Base Characters [Standard]** — `Superhero_Male_FullBody.gltf`, `Superhero_Female_FullBody.gltf`, hairstyles, textures
- **Universal Animation Library [Standard]** — `UAL1_Standard.glb` (same 65-bone skeleton, 43 clips)

```
cd tools/characters && npm install
node build-character.mjs  <male .gltf>   <hair .gltf (rigged to head bone)>  ../../client/public/characters/male.glb   0.33
node build-character.mjs  <female .gltf> <hair .gltf>                       ../../client/public/characters/female.glb 0.33
node build-animations.mjs <UAL1_Standard.glb>                               ../../client/public/characters/animations.glb
node build-skins.mjs      <Universal Base Characters dir>                    ../../client/public/characters
node build-lod.mjs        ../../client/public/characters/male.glb   # then female.glb
```

What the character script does: merges the hair onto the body skeleton, simplifies the meshes to ~1/3 (≈5k triangles per character), splits the body into **skin / shirt / trousers / shoes** primitives by which bones move each triangle (so the game can recolour clothes), and shrinks the textures to small WebP. The animation script keeps 13 clips, drops finger tracks and the mannequin mesh.

Note: the packs reference a couple of textures under slightly different names (`*_png.png`); copy the plain `.png` to the missing name before running.

`build-lod.mjs` adds a light copy of the body and hair (`*_LOD`, ~1.5–1.9k triangles instead of ~5k, eyes dropped) to a built character file, skinned to the same skeleton. Every clone in the game then carries both versions, and players beyond 25 m from the camera show the light one (`GltfCharacter.setFar`). It edits the file in place and is safe to run again.

## People in real clothes
Puts a person from the [Microsoft Rocketbox library](https://github.com/microsoft/Microsoft-Rocketbox) (MIT) on the skeleton all our clips are made for. Needs nothing but the files themselves; `three` comes from the repository's own `npm install`.

Put these in one folder:
- from Rocketbox: `<Name>.fbx` and its `*_color.tga` and `*_normal.tga` textures (a folder per person is tidier); `m_idle_breathe_01`, `m_walk_neutral_01`, `m_run_neutral_01` and `m_run_fast_01` from `Assets/Animations` (saved without the `.max`)
- from [Mesh2Motion](https://github.com/Mesh2Motion/mesh2motion-app) (CC0), `static/assets/human`: `skeleton.glb`, and `rifle-fire.glb` and `driving.glb` from `animations`

```
node build-rocketbox.mjs <folder> Male_Adult_18 <folder>/skeleton.glb ../../client/public/characters/dressed/hoodie.glb
node build-clips.mjs     dressed-clips.json <folder>                  ../../client/public/characters/dressed/animations.glb
```

| File | Person |
|---|---|
| `hoodie` | Male_Adult_18 |
| `denim` | Male_Adult_12 |
| `jacket` | Male_Adult_04, built with `--no-strands` |
| `leather` | Female_Adult_07 |
| `cardigan` | Female_Adult_09 |
| `blonde` | Female_Adult_13 |
| `checked` | Delivery_Male_01, `--street` |
| `windbreaker` | Male_Adult_17, `--street` |
| `purple` | Female_Adult_03, `--street` |
| `green` | Female_Adult_17, `--street` |
| `law/police` | Police_Male_06, `--no-strands` |
| `law/swat` | Police_Male_02, `--no-strands` |
| `law/guard` | Security_Male_01, `--no-strands` |

`--street` makes a passer-by: the light body and its colour textures alone, 175–270 kB. A new passer-by also needs their file name in `STREET` (`client/src/entities/characterAssets.ts`). A new person to play as needs it in `PEOPLE` and an entry in `DEFAULT_COSMETICS` (`shared/src/config/progression.ts`), and a portrait for the wardrobe: add them to `portraits.mjs` and, with `npm run dev:client` running, `node portraits.mjs`.

How it fits: Mesh2Motion's bones have the names and axes of our own, so its clips and ours are interchangeable. Rocketbox's differ (`rocketbox.mjs` has the list), and its people rest with their arms down instead of straight out. `build-rocketbox.mjs` keeps the person's joints and gives them our axes, set so that our clips land where they should. One animation file then serves every person built this way, and a new one costs only their own 400–565 kB. Strands of hair, beard edges and lashes are a cut-out texture on flat cards (a third draw call); the far copy leaves them out.

`dressed-clips.json` says which clips to take. `speed` retimes a walk or run so its feet cover the ground at the pace `GltfCharacter` expects (the script measures it from the planted foot), `square` makes the chest face ahead whatever the legs do, `still` keeps one pose.
