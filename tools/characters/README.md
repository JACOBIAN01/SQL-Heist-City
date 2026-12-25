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
| `law/police` | Police_Male_06, `--no-strands` |
| `law/swat` | Police_Male_02, `--no-strands` |
| `law/guard` | Security_Male_01, `--no-strands` |

A new person to play as needs it in `PEOPLE` and an entry in `DEFAULT_COSMETICS` (`shared/src/config/progression.ts`), and a portrait for the wardrobe: add them to `portraits.mjs` and, with `npm run dev:client` running, `node portraits.mjs`.

`--fine` keeps every triangle (6,400–9,000) and four times the texture, 0.9–1.4 MB. The six players come both ways: the small file for the first load, and the fine one of the same name in `dressed/fine/`, which `sharpen` gives everybody once play has started. The law is only built fine, since it streams anyway. Two extra textures say what shines (`*_specular.tga`): buckles, lips, leather.

### Passers-by
`--street` makes a passer-by: 6,000 triangles for close by and 1,500 for afar, no strands of hair, hands half closed instead of finger bones, and face and clothes on one sheet (one for colour, one for folds), 390–560 kB each. They go into `client/public/characters/street/`, and their file name into `STREET` (`client/src/entities/characterAssets.ts`); `f-` and `m-` say whose recordings they move by.

```
node build-rocketbox.mjs <folder> Female_Adult_01 <folder>/skeleton.glb ../../client/public/characters/street/f-pink.glb --street
node street-clips.mjs > street-clips.json
node build-clips.mjs street-clips.json <folder> ../../client/public/characters/street/moves.glb
```

The recipe needs the recordings it names from Rocketbox's `Assets/Animations`, each as `m_…` and `f_…`, and `Male_Adult_18.fbx` and `Female_Adult_01.fbx`, whose joints they were made for. It writes 15 poses a second without fingers; `length` cuts a long recording and melts its end into its beginning.

| File | Person |
|---|---|
| `f-suit` | Business_Female_01 |
| `f-skirtsuit` | Business_Female_03 |
| `f-pink` | Female_Adult_01 |
| `f-skirt` | Female_Adult_02 |
| `f-blouse` | Female_Adult_05 |
| `f-scarf` | Female_Adult_06 |
| `f-dress` | Female_Adult_11 |
| `f-blazer` | Female_Adult_14 |
| `f-purple` | Female_Adult_03 |
| `f-green` | Female_Adult_17 |
| `m-bluesuit` | Business_Male_02 |
| `m-waistcoat` | Business_Male_04 |
| `m-shirt` | Business_Male_06 |
| `m-shorts` | Male_Adult_01 |
| `m-jumper` | Male_Adult_02 |
| `m-gilet` | Male_Adult_05 |
| `m-lightblue` | Male_Adult_08 |
| `m-redjacket` | Male_Adult_10 |
| `m-argyle` | Male_Adult_13 |
| `m-bluetee` | Male_Adult_16 |
| `m-dark` | Male_Adult_20 |
| `m-checked` | Delivery_Male_01 |
| `m-windbreaker` | Male_Adult_17 |

How it fits: Mesh2Motion's bones have the names and axes of our own, so its clips and ours are interchangeable. Rocketbox's differ (`rocketbox.mjs` has the list), and its people rest with their arms down instead of straight out. `build-rocketbox.mjs` keeps the person's joints and gives them our axes, set so that our clips land where they should. One animation file then serves every person built this way, and a new one costs only their own 400–565 kB. Strands of hair, beard edges and lashes are a cut-out texture on flat cards (a third draw call); the far copy leaves them out.

`dressed-clips.json` says which clips to take. `speed` retimes a walk or run so its feet cover the ground at the pace `GltfCharacter` expects (the script measures it from the planted foot), `square` makes the chest face ahead whatever the legs do, `still` keeps one pose.

## Guns

`build-guns.mjs` makes `client/public/guns/guns.glb` from two scans by Poly Haven (CC0). Download the
2K glTF of [service_pistol](https://polyhaven.com/a/service_pistol) and
[bolt_action_rifle_7_62](https://polyhaven.com/a/bolt_action_rifle_7_62) into a folder each, then:

```
node build-guns.mjs --src <folder> --out ../../client/public/guns/guns.glb
```

Look at the result with `character.html?rack` (all guns, `&flash` as they fire) and `?gun=sniper`.
