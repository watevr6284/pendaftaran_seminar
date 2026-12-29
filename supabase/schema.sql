-- =====================================================================
-- PENDAFTARAN SEMINAR PKL — Skema Supabase
-- Cara pakai: buat project di https://supabase.com (mis. nama
-- "seminar-pkl", region Singapore), lalu tempel SELURUH isi file ini
-- di SQL Editor project tersebut, lalu klik Run.
--
-- Keamanan (RLS):
--   * Publik/anon  : hanya bisa INSERT pendaftaran (form mahasiswa).
--   * Admin login  : bisa membaca dan menghapus semua pendaftaran.
--   * Tidak ada yang bisa membaca data tanpa login admin.
-- =====================================================================

create table if not exists public.pendaftaran_seminar_pkl (
  id        uuid primary key default gen_random_uuid(),
  kode      text not null unique,
  waktu     timestamptz not null default now(),
  tahun     text not null check (tahun ~ '^\d{4}/\d{4}$'),
  semester  text not null check (semester in ('Ganjil', 'Genap')),
  prodi     text not null default '' check (prodi in ('', 'Alat Berat', 'Teknologi Rekayasa Manufaktur', 'Alat Berat RPL')),
  nim       text not null check (nim ~ '^[0-9]{1,9}$'),
  nama      text not null check (char_length(nama) >= 3),
  kelas     text not null check (char_length(kelas) >= 2),
  hp        text not null check (char_length(hp) >= 9),
  judul     text not null check (char_length(judul) >= 10),
  dosen     text not null check (char_length(dosen) >= 3),
  dosen2    text not null default '',
  file_path text not null default '',
  file_name text not null default '',
  constraint pendaftaran_unik_periode unique (nim, tahun, semester)
);

comment on table public.pendaftaran_seminar_pkl is
  'Pendaftaran Seminar PKL Politeknik Negeri Balikpapan (form publik, admin via Supabase Auth)';

alter table public.pendaftaran_seminar_pkl enable row level security;

-- Form publik: mahasiswa bisa menambah pendaftaran, tidak bisa membaca/mengubah.
drop policy if exists "publik_bisa_daftar" on public.pendaftaran_seminar_pkl;
create policy "publik_bisa_daftar"
  on public.pendaftaran_seminar_pkl
  for insert
  to anon
  with check (true);

-- Admin yang login (Authentication > Users): boleh membaca semua data.
drop policy if exists "admin_bisa_baca" on public.pendaftaran_seminar_pkl;
create policy "admin_bisa_baca"
  on public.pendaftaran_seminar_pkl
  for select
  to authenticated
  using (true);

-- Admin yang login: boleh menghapus data.
drop policy if exists "admin_bisa_hapus" on public.pendaftaran_seminar_pkl;
create policy "admin_bisa_hapus"
  on public.pendaftaran_seminar_pkl
  for delete
  to authenticated
  using (true);

-- Admin yang login: boleh mengubah data (edit pendaftaran).
drop policy if exists "admin_bisa_ubah" on public.pendaftaran_seminar_pkl;
create policy "admin_bisa_ubah"
  on public.pendaftaran_seminar_pkl
  for update
  to authenticated
  using (true)
  with check (true);

-- Admin yang login: boleh menambah data (import CSV dari panel admin).
drop policy if exists "admin_bisa_tambah" on public.pendaftaran_seminar_pkl;
create policy "admin_bisa_tambah"
  on public.pendaftaran_seminar_pkl
  for insert
  to authenticated
  with check (true);

-- ---------------------------------------------------------------------
-- Migrasi: dua jenis pendaftaran (PKL & Seminar Proposal Tugas Akhir)
-- pada tabel yang sama, dibedakan kolom jenis.
-- ---------------------------------------------------------------------
alter table public.pendaftaran_seminar_pkl
  add column if not exists jenis text not null default 'PKL'
  check (jenis in ('PKL', 'PROPOSAL_TA', 'UJIAN_TA'));

-- NIM yang sama boleh mendaftar PKL dan Proposal TA pada periode yang sama.
do $$
begin
  alter table public.pendaftaran_seminar_pkl
    drop constraint if exists pendaftaran_unik_periode;
  alter table public.pendaftaran_seminar_pkl
    add constraint pendaftaran_unik_periode unique (jenis, nim, tahun, semester);
exception
  when duplicate_object then null;
end $$;

-- NIM harus angka saja, maksimal 9 digit.
-- NOT VALID: baris lama (bila ada) tidak menggagalkan migrasi,
-- tetapi semua INSERT/UPDATE baru wajib memenuhi aturan ini.
do $$
begin
  alter table public.pendaftaran_seminar_pkl
    drop constraint if exists pendaftaran_seminar_pkl_nim_check;
  alter table public.pendaftaran_seminar_pkl
    add constraint pendaftaran_seminar_pkl_nim_check
    check (nim ~ '^[0-9]{1,9}$') not valid;
exception
  when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------
-- Migrasi lanjutan: opsi prodi ketiga, pembimbing 2, file proposal TA
-- ---------------------------------------------------------------------
do $$
begin
  alter table public.pendaftaran_seminar_pkl
    drop constraint if exists pendaftaran_seminar_pkl_prodi_check;
  alter table public.pendaftaran_seminar_pkl
    add constraint pendaftaran_seminar_pkl_prodi_check
    check (prodi in ('', 'Alat Berat', 'Teknologi Rekayasa Manufaktur', 'Alat Berat RPL'));
exception
  when duplicate_object then null;
end $$;

alter table public.pendaftaran_seminar_pkl
  add column if not exists dosen2 text not null default '';
alter table public.pendaftaran_seminar_pkl
  add column if not exists file_path text not null default '';
alter table public.pendaftaran_seminar_pkl
  add column if not exists file_name text not null default '';

-- Bucket privat untuk file proposal TA (unduhan memakai signed URL admin)
insert into storage.buckets (id, name, public)
values ('proposal-ta', 'proposal-ta', false)
on conflict (id) do nothing;

drop policy if exists "anon_upload_proposal" on storage.objects;
create policy "anon_upload_proposal"
  on storage.objects for insert to anon
  with check (bucket_id = 'proposal-ta');

drop policy if exists "auth_upload_proposal" on storage.objects;
create policy "auth_upload_proposal"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'proposal-ta');

drop policy if exists "auth_baca_proposal" on storage.objects;
create policy "auth_baca_proposal"
  on storage.objects for select to authenticated
  using (bucket_id = 'proposal-ta');

drop policy if exists "auth_hapus_proposal" on storage.objects;
create policy "auth_hapus_proposal"
  on storage.objects for delete to authenticated
  using (bucket_id = 'proposal-ta');

-- ---------------------------------------------------------------------
-- Migrasi lanjutan: jenis ketiga Ujian Tugas Akhir (UJIAN_TA)
-- ---------------------------------------------------------------------
do $$
begin
  alter table public.pendaftaran_seminar_pkl
    drop constraint if exists pendaftaran_seminar_pkl_jenis_check;
  alter table public.pendaftaran_seminar_pkl
    add constraint pendaftaran_seminar_pkl_jenis_check
    check (jenis in ('PKL', 'PROPOSAL_TA', 'UJIAN_TA'));
exception
  when duplicate_object then null;
end $$;
