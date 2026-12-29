-- Jalankan SEKALI di SQL Editor project Supabase Seminar PKL
-- (project yang sama dengan seminar-pkl/supabase-config.js).
alter table public.pendaftaran_seminar_pkl
  add column if not exists prodi text not null default ''
  check (prodi in ('', 'Alat Berat', 'Teknologi Rekayasa Manufaktur'));
