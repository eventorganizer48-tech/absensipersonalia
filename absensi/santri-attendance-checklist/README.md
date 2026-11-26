# SANTRI ATTENDANCE

Starter website absensi dan manajemen tugas panitia. Stack: HTML, CSS, JavaScript, Supabase, Netlify.

## Isi paket
- `index.html`: halaman awal.
- `absensi.html`: absensi publik dengan pencarian ID (integrasi lookup menyusul).
- `login.html`: login admin.
- `admin/dashboard.html`: manajemen panitia admin, tambah manual, import Excel, dan daftar panitia.
- `supabase/schema.sql`: skema dasar akun admin, absensi, tugas.
- `supabase/committee-import.sql`: tabel panitia, kebijakan admin, RPC import Excel, dan lookup identitas minimum.

## Menjalankan
1. Ekstrak ZIP.
2. Buka folder di VS Code.
3. Jalankan `index.html` dengan ekstensi Live Server.

## Menyiapkan Supabase
1. Buat project di https://supabase.com/dashboard.
2. Di SQL Editor, jalankan `supabase/schema.sql` terlebih dahulu.
3. Jalankan `supabase/committee-import.sql` setelahnya.
4. Buka Project Settings > API dan salin Project URL serta publishable/anon key.
5. Isi placeholder di `assets/js/supabase.js`.

## Mengaktifkan admin pertama
1. Daftarkan akun admin dari `login.html`.
2. Verifikasi email jika diminta.
3. Dari SQL Editor, jalankan perintah berikut dengan email admin milik Anda:
   `UPDATE public.profiles SET role='super_admin', approval_status='approved' WHERE email='EMAIL_ADMIN_UTAMA';`
4. Login kembali. Jangan berikan role admin dari form publik.

## Import Excel
Di dashboard admin, pilih **Unduh Template Excel**. Isi kolom:
- `ID Panitia` (wajib dan unik)
- `Nama` (wajib)
- `Kamar`
- `Foto` (opsional, untuk path foto yang sudah tersimpan)
- `Aktif` (Ya/Tidak)

Ketentuan import:
- ID baru ditambahkan.
- ID yang sudah ada diperbarui.
- Data yang tidak ada dalam file tidak dihapus.
- Jika kolom Foto kosong, foto lama tetap dipertahankan.

## Keamanan dan status pengerjaan
- Jangan pernah memasukkan `service_role` key ke frontend.
- Data direktori panitia hanya dapat dibaca/diubah melalui dashboard admin, kecuali fungsi lookup publik yang hanya mengembalikan ID, nama, kamar, dan path foto panitia aktif.
- Halaman absensi publik belum menyimpan absensi. Check-in/out harus dilanjutkan dengan endpoint server-side/RPC yang tervalidasi, pembatasan frekuensi, dan aturan satu kali per hari.
- Foto panitia menggunakan bucket privat; alur signed URL perlu diselesaikan saat integrasi foto.
- Import Excel membutuhkan koneksi internet untuk memuat library SheetJS dari CDN.
- Paket ini adalah starter tahap awal, belum siap produksi sebelum integrasi dan pengujian alur absensi/tugas selesai.


## Modul admin tambahan
Setelah `schema.sql` dan `committee-import.sql`, jalankan `supabase/admin-modules.sql`.
Dashboard admin kini menyiapkan:
- Kontrol jam absensi masuk/keluar.
- Monitoring catatan absensi panitia.
- Tambah pekerjaan harian dan tetapkan ke satu atau banyak panitia.
- Arsip pekerjaan (soft delete) dengan riwayat checklist tetap tersimpan.
- Laporan checklist dan ekspor CSV berbentuk file Excel-compatible (.xlsx).

Catatan: tabel absensi admin saat ini adalah `committee_attendance`, terpisah dari tabel `attendance` lama yang terkait profil akun. Pengisian absensi publik dan checklist panitia dari halaman tanpa login belum diaktifkan; perlu endpoint server-side yang memverifikasi ID dan mengunci perubahan agar pengguna tidak dapat memalsukan identitas atau status. Dashboard admin memerlukan SQL tambahan di atas sebelum modul-modul baru bekerja.

\n## Integrasi absensi\n\n1. Jalankan `supabase/fix-attendance-and-permissions.sql` setelah tiga SQL utama.\n2. Pastikan `assets/js/supabase.js` berisi URL project dan publishable key yang benar.\n3. Halaman `absensi.html` memakai `assets/js/attendance.js` untuk pencarian ID dan pencatatan masuk/keluar melalui RPC server.\n4. Jalankan melalui Live Server atau hosting.\n\n**Batas keamanan:** ID saja tidak membuktikan identitas orang. Orang yang mengetahui ID panitia lain berpotensi melakukan absensi atas namanya. Untuk penggunaan resmi, tambahkan PIN pribadi atau QR rahasia. RPC ini memvalidasi jadwal dan mencegah pencatatan ganda, tetapi bukan verifikasi identitas.\n\n**Foto:** bucket `committee-photos` tetap privat. Versi ini menampilkan inisial jika URL foto aman belum tersedia. Jangan menjadikan bucket publik hanya agar foto tampil.\n

## Dashboard Checklist Pekerjaan Panitia

1. Jalankan `supabase/checklist-panitia.sql` di Supabase SQL Editor setelah SQL utama.
2. `absensi.html` menampilkan panel Checklist Pekerjaan Saya di bawah kartu absensi.
3. Daftar tugas diambil berdasarkan ID panitia yang sedang dicari.
4. Tombol "Tandai selesai" memperbarui assignment melalui RPC server.
5. Admin dapat memantau status melalui modul laporan checklist yang sudah ada.

Catatan keamanan: alur panitia masih memakai ID saja. ID yang diketahui orang lain dapat digunakan untuk melihat/menandai tugas atas nama pemilik ID. Sebelum dipakai untuk absensi resmi, tambahkan PIN pribadi atau QR rahasia yang diverifikasi di server.
