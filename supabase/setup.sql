-- =========================================================
-- Kien.dev portfolio — Supabase setup
-- Run once in Supabase → SQL Editor → New query → paste → Run.
-- Safe to re-run: policies are recreated; seed rows are only added if missing (your edits are kept).
-- =========================================================

-- ---------- tables ----------
create table if not exists public.projects (
  id          text primary key,
  sort        int  not null default 0,          -- smaller = earlier on the page
  name        text not null,
  org         text,
  tag         text,
  icon        text default '🎮',              -- emoji fallback when there is no image
  img         text,                             -- icon URL (Supabase Storage or /assets/...)
  colors      text[] default array['#2d2be8', '#1f1db8', '#8f8dff'],
  angle       int,
  description text,
  chips       text[] default '{}',
  link        text,
  updated_at  timestamptz not null default now()
);

create table if not exists public.settings (
  key   text primary key,
  value text
);

-- ---------- row level security ----------
-- Everyone may read; only signed-in users may write.
-- Turn OFF public sign-ups (Authentication → Sign In / Providers → "Allow new users to sign up")
-- and create your own user by hand, so "signed-in" means only you.
alter table public.projects enable row level security;
alter table public.settings enable row level security;

drop policy if exists "public read projects"  on public.projects;
drop policy if exists "owner write projects"  on public.projects;
drop policy if exists "public read settings"  on public.settings;
drop policy if exists "owner write settings"  on public.settings;

create policy "public read projects" on public.projects for select using (true);
create policy "owner write projects" on public.projects for all to authenticated using (true) with check (true);
create policy "public read settings" on public.settings for select using (true);
create policy "owner write settings" on public.settings for all to authenticated using (true) with check (true);

-- ---------- storage: icons + CV ----------
insert into storage.buckets (id, name, public)
values ('portfolio', 'portfolio', true)
on conflict (id) do update set public = true;

drop policy if exists "portfolio public read"  on storage.objects;
drop policy if exists "portfolio owner insert" on storage.objects;
drop policy if exists "portfolio owner update" on storage.objects;
drop policy if exists "portfolio owner delete" on storage.objects;

create policy "portfolio public read"  on storage.objects for select using (bucket_id = 'portfolio');
create policy "portfolio owner insert" on storage.objects for insert to authenticated with check (bucket_id = 'portfolio');
create policy "portfolio owner update" on storage.objects for update to authenticated using (bucket_id = 'portfolio');
create policy "portfolio owner delete" on storage.objects for delete to authenticated using (bucket_id = 'portfolio');

-- ---------- seed: current projects + CV ----------
insert into public.projects (id, sort, name, org, tag, icon, img, colors, angle, description, chips, link)
values
  ('aqua', 10, 'Aqua Twist: Color Flow Puzzle', 'Titan Studio', 'Live', '💧', 'assets/icons/aqua.webp',
   array['#3fa9f5', '#1b6fd1', '#8fd8ff']::text[], 160, 'Built an automated level solver that verifies every level is solvable before it ships, plus the Daily feature, A/B test variants and a full UI reskin.',
   array['Level Solver', 'A/B Testing', 'Daily Mode', 'UI Reskin']::text[], 'https://play.google.com/store/apps/details?id=com.no1ornothing.water.sort.color.twist'),
  ('arrow', 20, 'Arrow Away – Escape Puzzle', 'CDiT', 'Live', '🏹', 'assets/icons/arrow.webp',
   array['#ff5a6e', '#a8203a', '#ffb0ba']::text[], 70, 'Built an internal tool that lets the marketing team create ad creatives directly from gameplay.',
   array['Marketing Tool', 'Ad Creatives', 'Gameplay']::text[], 'https://play.google.com/store/apps/details?id=com.ig.arrow.away'),
  ('sorty', 30, 'Sorty Birds: Color Puzzle', 'Titan Studio', 'Live', '🐦', 'assets/icons/sorty.webp',
   array['#2bb5a0', '#127466', '#7fe3cf']::text[], 100, 'Core puzzle gameplay with data-driven levels designers can tweak without code, pooled objects and juicy feedback.',
   array['Data-driven Levels', 'Object Pooling', 'DOTween']::text[], 'https://play.google.com/store/apps/details?id=lm.sorty.birds.color.puzzle'),
  ('wooden', 40, 'Wooden Screw: Nuts and Bolts', 'Titan Studio', 'Live', '🔩', 'assets/icons/wooden.webp',
   array['#c27a3a', '#8a4b1d', '#e3a86b']::text[], 30, 'Migrated a live game from Unity 2022 to Unity 6, resolving API changes, and upgraded AppLovin, Firebase and Adjust to keep monetization & analytics stable.',
   array['Unity 6 Migration', 'AppLovin MAX', 'Firebase', 'Adjust']::text[], 'https://play.google.com/store/apps/details?id=ttg.woodscrew.puzzle.wood.nuts.bolts'),
  ('yarn', 50, 'Yarn In: Color Jam', 'Titan Studio', 'Live', '🧶', 'assets/icons/yarn.webp',
   array['#ff7eb6', '#d63c86', '#ffc2dc']::text[], 250, 'Color-jam puzzle gameplay, editor tooling for level design and UI / VFX / audio polish to lift engagement.',
   array['Editor Tools', 'UI / VFX', 'ScriptableObject']::text[], 'https://play.google.com/store/apps/details?id=lm.yarn.in.color.jam'),
  ('glow', 60, 'Glow Diamond Color Sort', 'Titan Studio', 'Live', '💎', 'assets/icons/glow.webp',
   array['#ffd84d', '#e0a400', '#fff0a8']::text[], 300, 'Sorting puzzle with a clean gameplay / presentation split via Service Locator, tuned for smooth mobile performance.',
   array['Service Locator', 'Performance', 'Mobile']::text[], 'https://play.google.com/store/apps/details?id=lm.glow.diamond.color.sort'),
  ('grill', 70, 'Grill Puzzle: Food Sort', 'CDiT · Sole developer', 'Solo', '🍢', 'assets/icons/grill.webp',
   array['#ff8a3d', '#b8431b', '#ffc08a']::text[], 210, 'Owned the entire codebase from prototype to release: hundreds of data-driven levels, boosters, animation & audio feedback, ads / analytics SDKs.',
   array['Solo Dev', 'Boosters', 'AppLovin', 'Firebase']::text[], 'https://play.google.com/store/apps/details?id=grill.puzzle.food.sort'),
  ('wool', 80, 'Wool Sort Puzzle', 'CDiT · Sole developer', 'Solo', '🐑', 'assets/icons/wool.webp',
   array['#8d6cff', '#4b2fbf', '#c3b1ff']::text[], 340, 'Sole developer from prototype to release. Level data organised in ScriptableObject/JSON to add and balance levels without touching code.',
   array['Solo Dev', 'JSON Levels', 'Adjust']::text[], 'https://play.google.com/store/apps/details?id=com.ig.thread.sort'),
  ('sylvans', 90, 'Stand With Sylvans', 'PC · GameHub Vietnam 2025', 'Top 10', '🌿', null,
   array['#3e9c5a', '#1d5fa8', '#9bdc7a']::text[], 190, 'Card strategy × tower defense for PC. AI & combat with State Machines and NavMesh Agents; data-driven cards, characters, skills & upgrades.',
   array['State Machine', 'NavMesh', 'ScriptableObject', 'PC']::text[], null),
  ('vr', 100, 'VR FPS Multiplayer', 'AVSTC Lab · Meta Quest', 'VR', '🥽', null,
   array['#5a4bd6', '#241a6b', '#9d93ff']::text[], 15, 'Meta XR SDK for tracking, controllers and interaction; real-time multiplayer with Photon — custom event codes, room members, state history and ownership transfer.',
   array['Meta XR SDK', 'Photon', 'Multiplayer']::text[], null),
  ('labs', 110, 'Virtual Electronics Labs', 'CDiT · 6 projects, 10+ labs', 'WebGL', '⚡', null,
   array['#25c6e8', '#106f8f', '#a5ecff']::text[], 120, 'Interactive 3D instruments and physics cables, real-time waveforms, MATLAB via DLL, MQTT & Arduino Serial, SCORM packaging with auto-grading for LMS.',
   array['WebGL', 'SCORM', 'MQTT', 'Arduino', 'MATLAB DLL']::text[], null)
on conflict (id) do nothing;

insert into public.settings (key, value)
values ('cv', '/assets/CV_NguyenChiKien_UnityDeveloper.pdf')
on conflict (key) do nothing;
