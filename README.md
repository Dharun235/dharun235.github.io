# dharun235.github.io

Portfolio website: one static page, no build step.

- `index.html`: all content. Projects with a picture are in `.projects`, the rest in `.more`.
- `style.css`, `main.js`: styles, the robot arm menu and the project clips.
- One section shows at a time. The arm’s blocks pick it.
- `media/`: project clips (`.mp4`) with a poster image (`.webp`) of the same name.
- `cv.html`: redirects old links to the main page.

Run it with `python3 -m http.server 8000`.

Font: [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk) (OFL).
