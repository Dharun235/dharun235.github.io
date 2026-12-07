# dharun235.github.io

Portfolio website. The home page is a small robot lab: a UR5e arm on a table follows
the cursor, and each block on the table opens one section of the site. One section is
shown at a time.

## Layout

- `index.html`: page shell (top bar, lab, section view, index).
- `sections/*.html`: the content of each section, loaded on demand.
- `js/sections.js`: the list and order of sections.
- `js/router.js`: hash routes (`#/` for the lab, `#/<section>` for a section).
- `js/lab/`: the Three.js scene: `stage.js` (renderer, lights, table),
  `robot.js` (UR5e model, vacuum gripper, inverse kinematics), `blocks.js`, `lab.js`.
- `css/site.css`, `css/sections.css`: styles.
- `assets/models/ur5e.glb`: the robot, built by `tools/build-robot.mjs` from the
  [MuJoCo Menagerie UR5e model](https://github.com/google-deepmind/mujoco_menagerie/tree/main/universal_robots_ur5e)
  (BSD-3-Clause, see `assets/models/LICENSE-ur5e.txt`).

## Run locally

Sections are fetched, so serve the folder instead of opening the file:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. Add `?debug` to the URL to expose the scene as `window.__lab`.

## Add or edit a section

Edit `sections/<id>.html`. To add one, create the file and add it to `js/sections.js`
(`block: true` also puts a block for it on the table).
