# Kien.dev — Portfolio

Static portfolio site (HTML/CSS/JS, no build step), live at https://kienching.netlify.app

- Run locally: `python -m http.server 5500` → http://localhost:5500
  (opening `index.html` straight from disk won't load the project data — it is fetched)
- Vortex text rings: `RINGS` in `js/main.js`

## Content (Supabase)
Projects and the CV link are stored in Supabase and edited live at **/admin** — changes show
on the site immediately, no redeploy.

- Connection: `js/config.js` (Project URL + anon/publishable key only — never the service_role key)
- Database, permissions, storage bucket and seed data: `supabase/setup.sql`
- Fallback when Supabase is not configured or unreachable: `data/projects.json`, `data/site.json`

### One-time setup
1. Supabase → SQL Editor → run `supabase/setup.sql`.
2. Authentication → Sign In / Providers → turn **off** "Allow new users to sign up".
3. Authentication → Users → **Add user** (your email + password, auto-confirm).
4. Fill `js/config.js`, deploy, then log in at `/admin`.
