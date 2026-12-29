# Landing page

A static page with no build step. ES modules need a web server, so opening `index.html` directly will not work.

```bash
python3 -m http.server 4173 -d site   # http://localhost:4173
```

- `js/stage.js` holds one pose per scroll chapter for every 3D object; edit it to change the choreography.
- `js/models.js` and `js/props.js` build the models in code; `js/screens.js` draws the terminal screens.
- `vendor/` is three.js (MIT, see `vendor/THREE-LICENSE`), minified with esbuild. It is exempt from the line limit.
- `assets/` holds copies of the logo, a screenshot and fonts. The name and logo are covered by `TRADEMARK.md`.
