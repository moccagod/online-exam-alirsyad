# Database lokal CBT

Status 15 Desember 2026: `cbt.smkalirsyadjkt.sch.id` memakai PostgreSQL 17 dan PostgREST lokal di VPS. Perubahan ini hanya untuk backend CBT `/var/www/online-exam-cbt/online-exam-backend` dan PM2 `online-exam-cbt-backend` pada port 3001.

- Pod Podman `online-exam-cbt-db`: PostgreSQL `127.0.0.1:5434`, PostgREST `127.0.0.1:3006`.
- Database `cbt_exam`, volume dan backup `/var/lib/online-exam-cbt-db/`, secret `/root/.config/online-exam-cbt-db/`.
- Backup database dan gambar dibuat setiap hari pukul 03.15 WIB oleh `online-exam-cbt-db-backup.timer`. Backup tetap di VPS sesuai permintaan.
- `ENABLE_TYPEORM=false`; skema sumber tidak diubah. Gambar soal disimpan privat di `EXAM_IMAGE_DIR` dan disajikan melalui endpoint backend yang memeriksa izin.
- Salinan backend dan konfigurasi Supabase sebelum cutover ada di `/var/lib/online-exam-cbt-db/rollback-backend/`. Dump final sumber ada di `source-final.dump`. Jangan hapus sampai masa rollback selesai.

Sumber adalah Supabase `fyigtwyftzqsqgxbwevj` PostgreSQL 17.12. Dump `public` berisi 17 tabel; semua jumlah baris cocok pada restore final. Bucket gambar soal berisi 0 objek. Backend staging dan produksi lulus permintaan baca admin, guru, siswa, laporan, serta penolakan akses tanpa token. RPC `exam_close_due` lulus pada salinan sebelum dump final. Backup setelah cutover sudah dipulihkan ke database uji dengan jumlah baris cocok.

Periksa kesehatan dengan `pm2 describe online-exam-cbt-backend`, `systemctl status online-exam-cbt-db.service online-exam-cbt-db-backup.timer`, dan `podman ps --filter pod=online-exam-cbt-db`. Uji restore dengan `bash /root/cbt-db-migration/verify-backup.sh /var/lib/online-exam-cbt-db/backups/database-TIMESTAMP.dump`; skrip membuat database uji baru dan tidak mengubah `cbt_exam`.

Jika rollback diperlukan, hentikan penulisan CBT lebih dulu dan periksa data baru yang sudah masuk ke PostgreSQL lokal. Mengembalikan backend ke Supabase tanpa menyalin perubahan itu akan menghilangkan hasil ujian baru. Setelah rekonsiliasi, hentikan **hanya** `online-exam-cbt-backend`, pulihkan `.env`, `src/`, dan `dist/` dari `rollback-backend/`, lalu restart proses tersebut. Jangan mengubah PostgreSQL 16, aplikasi lain, pod staging portal lama, atau database Supabase sumber.
