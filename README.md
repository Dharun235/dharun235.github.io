# dharun235.github.io

Portfolio website. The home page is a small robot lab: a UR5e arm on a table follows
the cursor, and each block on the table opens one section of the site. One section is
shown at a time.

## Layout

- `index.html`: page shell (top bar, lab, section view, index).
- `sections/*.html`: the content of each section, loaded on demand.
- `js/sections.js`: the list and order of sections, and the part shape used for each.
- `js/router.js`: hash routes. Each level is a table of parts: `#/` (sections), `#/projects`
  (groups such as Featured / Portfolio / Hobby), `#/projects/portfolio` (entries), `#/projects/portfolio/3`
  (one entry, held by the arm). Sections without groups skip the group level.
- `js/lab/`: the Three.js scene: `stage.js` (renderer, lights, table),
  `robot.js` (UR5e model, vacuum gripper, inverse kinematics), `blocks.js` (the parts), `pads.js` (Back / Home pads), `lab.js`.
- `cv.html`: every section on one plain page, no JavaScript (linked as "Plain CV" in the top bar).
  Generated from `sections/*.html` by `node tools/build-cv.mjs`; rerun it after editing a section.
- `css/site.css`, `css/sections.css`, `css/cv.css`: styles.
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
