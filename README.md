# Kien.dev — Portfolio

Static portfolio site (HTML/CSS/JS, no build step), live at https://kienching.netlify.app

- Run locally: `python -m http.server 5500` → http://localhost:5500
  (opening `index.html` straight from disk won't load the project data — it is fetched from `data/`)
- Projects / planets: `data/projects.json` (order = order on the page, 3 per page)
- CV link: `data/site.json` → `cv`; the PDF lives in `assets/`
- Vortex text rings: `RINGS` in `js/main.js`

## Admin (Decap CMS)
Edit projects and upload a new CV at https://kienching.netlify.app/admin — log in with GitHub.
Each "Publish" commits to this repo and Netlify redeploys (~1 min). Config: `admin/config.yml`.

Local editing without GitHub login: run `npx decap-server` and the local server above,
then open http://localhost:5500/admin/
