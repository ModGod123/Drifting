# Ultimate Drift

A browser drifting sandbox. Three.js r188, plain ES modules, no build step.

Run it: `npx serve .` (or any static server) in this folder, then open the address it prints. Opening index.html straight from disk will not work, because browsers block ES modules on file://.

| Folder | What lives there |
|---|---|
| src/core | Game loop, 400 Hz physics scheduler, input, cameras, weather and clock, AI driver |
| src/vehicle | Rigid body, tyre model, suspension, engine, gearbox, differential, car data. `CarBody.js` and `CarInterior.js` build the cars, `SoftBody.js` is the node-and-beam crash model, `Damage.js` handles panels, glass and wheels |
| src/tracks | Spline roads, collision world, endless generator, streaming, props, editor, JSON format |
| src/graphics | Materials, procedural textures, sky and light, post-processing, particles, presets |
| src/audio | Synthesised engine, tyre and ambient sound, music player, tag reader |
| src/scoring | Drift scoring, analysis, replay |
| src/city | City freeroam. `Plan.js` is the whole street plan, `Buildings.js` what stands on it, `Traffic.js` the other cars |
| src/studio | Replay editor: `Edit.js` is the list of shots, `Rigs.js` the cameras, `Exporter.js` and `Mp4.js` make the video file |
| src/storage | IndexedDB and localStorage |
| src/ui | Every screen and the driving HUD |

Add a car: copy an entry in `src/vehicle/CarData.js`. Add a location: copy an entry in `src/tracks/TrackLibrary.js`, or export one from the editor.
