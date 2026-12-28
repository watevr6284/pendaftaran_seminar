/* ============================================================================
   KONFIGURASI SUPABASE — isi dari project Supabase bro.
   Cara mendapatkan (±5 menit):
   1. Buka https://supabase.com → New project (nama mis. "seminar-pkl",
      region Singapore).
   2. Tunggu project selesai dibuat, lalu buka SQL Editor → tempel isi
      supabase/schema.sql → Run.
   3. Authentication → Providers → Email: aktifkan. Matikan "Confirm email".
   4. Authentication → Users → Add user: buat akun admin (email + password,
      centang "Auto Confirm User"). Akun inilah yang dipakai login di tab
      Data Pendaftar.
   5. Project Settings → API: salin "Project URL" dan "anon public key"
      ke bawah ini. Anon key memang boleh publik — keamanan ditegakkan RLS.
      JANGAN PERNAH mengisi service_role key di sini.
   6. Deploy folder seminar-pkl/ ke Vercel / Netlify / GitHub Pages, lalu
      bagikan link-nya ke mahasiswa. Mereka bisa mengisi dari mana saja.
   Selama url/anonKey kosong, aplikasi memakai localStorage (data hanya
   di browser ini) — sama seperti sebelumnya.
   ========================================================================== */
window.SEMINAR_PKL_SUPABASE = {
  url: "https://dehcaqiniutoviemuyhs.supabase.co",
  anonKey: "sb_publishable_WRuVSbBpVVz518nhvckQvg_3liA5cqd",
  /* Password admin KHUSUS mode lokal (bila url/anonKey dikosongkan), SHA-256 hex.
     Boleh dikosongkan: aplikasi meminta membuat password admin pada kunjungan
     pertama ke panel admin di browser itu. */
  /* Domain internal di balik username: login cukup ketik "admin",
     aplikasi mengirimnya sebagai admin@poltekba.ac.id ke Supabase Auth. */
  usernameDomain: "poltekba.ac.id",
  adminPasswordHash: ""
};
