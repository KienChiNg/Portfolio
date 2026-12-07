/* Supabase connection (public values — safe to ship in the browser).
   Fill these from Supabase → Project Settings → API:
     SUPABASE_URL      = "Project URL"
     SUPABASE_ANON_KEY = "anon public" / "publishable" key
   NEVER put the service_role / secret key here.
   While empty, the site falls back to data/projects.json and data/site.json. */
window.SITE_CONFIG = {
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: "",
  BUCKET: "portfolio",
};
