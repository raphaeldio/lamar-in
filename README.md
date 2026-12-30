# Lamarin

PWA pencari kerja dengan AI agent: unggah CV, sertifikat, atau portofolio, temukan lowongan dengan kecocokan 90% ke atas, simulasikan kehidupannya, lalu lamar sekaligus dan terima kabar balasan secara realtime.

- **Frontend:** React Native (Expo, Expo Router, React Native Web)
- **Backend:** Python, FastAPI, SQLite
- **Orchestrator:** LangGraph
- **Model:** Gemini

Lowongannya asli, diambil dari papan karier resmi perusahaan tanpa kunci API. Layanan lain berjalan dalam mode simulasi sampai kuncinya diisi. Aplikasi menandai layanan mana yang simulasi di halaman Pengaturan.

## Menjalankan

Butuh [uv](https://docs.astral.sh/uv/) dan Node.js.

```powershell
cd frontend; npm install; npm run build:web
```

```powershell
cd backend; uv run uvicorn app.main:app --port 8000
```

Buka http://localhost:8000. Backend menyajikan API dan hasil build PWA dari alamat yang sama.

Untuk mengembangkan tampilan, biarkan backend berjalan lalu jalankan `npm run web` di `frontend` dan buka http://localhost:8081. Service worker dan web push hanya aktif pada hasil build.

### Tampilan

Semua panel adalah kaca di depan langit hidup. Matahari di latar naik mengikuti tahap lamaran, dan satu gelombang cahaya memancar tiap kali tahap selesai.

- `frontend/src/theme/index.ts`: warna, huruf, jarak, dan pilihan tema terang/gelap.
- `frontend/src/theme/glass.css`: bahan kaca, kilau, dan gerakan (khusus web).
- `frontend/src/components/Backdrop.web.tsx`: langit WebGL. `FLOOR` dan `CEIL` membatasi terang-gelapnya supaya teks tetap terbaca.
- `frontend/src/components/Lens.web.tsx`: pembiasan tepi bilah navigasi. Hanya tampil di Chrome dan Edge; browser lain memakai kaca buram biasa.

## Mengaktifkan layanan nyata

Salin `backend/.env.example` menjadi `backend/.env`, isi yang diperlukan, lalu mulai ulang backend. Tiap layanan aktif sendiri-sendiri.

| Layanan | Isian | Catatan |
|---|---|---|
| Gemini | `GEMINI_API_KEY` | Dari Google AI Studio. Sesuaikan `GEMINI_MODEL` bila akun Anda memakai nama model lain. |
| Gmail | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `EMAIL_OVERRIDE_TO` | Aktifkan Gmail API, buat OAuth client tipe Web, daftarkan `http://localhost:8000/api/gmail/callback`, dan tambahkan akun demo sebagai test user. |
| Midtrans | `MIDTRANS_SERVER_KEY` | Hanya sandbox. Alamat produksi tidak ada di kode. |
| WhatsApp | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | Pesan bebas hanya sampai bila penerima baru saja mengirim pesan ke nomor bisnis. Selain itu, isi `WHATSAPP_TEMPLATE` dengan template yang sudah disetujui. |
| Jooble | `JOOBLE_API_KEY` | Opsional, menambah lowongan di luar papan karier resmi. Syaratnya sering tidak lengkap, jadi skor 90% jarang tercapai. |

Saat memakai hasil build di port 8000 dengan Gmail, isi `FRONTEND_URL=http://localhost:8000` supaya Anda kembali ke aplikasi setelah memberi izin.

**Pengaman email.** Selama `DEMO_MODE=true`, semua lamaran lewat Gmail dialihkan ke `EMAIL_OVERRIDE_TO`. Bila alamat itu kosong, Gmail tidak aktif. Mengubahnya menjadi `false` membuat email benar-benar terkirim ke perusahaan.

## Sumber lowongan

Dengan `JOB_SOURCE=live` (bawaan), lowongan berasal dari API publik Greenhouse, Lever, SmartRecruiters, dan Ashby, yaitu sistem yang dipakai perusahaan untuk situs karier mereka. Daftar perusahaannya ada di `backend/app/data/companies.json`; tambahkan baris untuk memperluasnya. Data disimpan 6 jam di `backend/var/jobs_cache.json`, dan iklan yang berumur lebih dari setahun dibuang.

- **LinkedIn dan JobStreet** tidak dipakai karena tidak menyediakan API pencarian lowongan untuk umum.
- **Papan ini tidak memuat email HR** dan tidak menerima lamaran dari pihak luar. Agent menyiapkan suratnya, lalu pengguna mengirim lewat formulir perusahaan. Lamaran tercatat sebagai "Perlu tindakan".
- **Gaji** hampir tidak pernah dicantumkan, jadi angka awal simulator hanya contoh.

Dengan `JOB_SOURCE=sample`, aplikasi memakai 56 lowongan fiktif beralamat email `.example`. Pakai mode ini untuk mendemokan pengiriman sekaligus dan balasan HR.

## Cara kerja agent

```
career     parse_documents → [konfirmasi profil] → search_jobs → score_jobs → personalize
           → [pilih lowongan] → check_entitlement → [paywall] → draft_applications
           → [setujui kiriman] → send_applications → notify
simulator  write_chapter → [pilihan] → write_chapter → ... → epilog
inbox      fetch → classify → update_status → notify
```

Kurung siku adalah `interrupt`: graph berhenti, tersimpan di SQLite, dan berlanjut setelah pengguna menjawab, termasuk setelah server dimulai ulang.

- **Skor** dihitung kode dari penilaian per kriteria: keterampilan 50, pengalaman 25, sertifikat 15, preferensi 10. Dibulatkan ke bawah.
- **Batas 5 gratis** diperiksa di server, dan sedang dimatikan oleh `ALL_FEATURES_FREE=true`.
- **Pengiriman** hanya terjadi di `send_applications`, sesudah persetujuan. Tiap lamaran diklaim sekali di database. Bila hasilnya tidak pasti, statusnya "Perlu dicek" dan tidak dikirim ulang otomatis.
- **Angka simulator** dihitung di `backend/app/simulation.py`. Model hanya menulis cerita, dan efek tiap pilihan dibatasi rentangnya.
- **Graph inbox** tidak punya jalur untuk mengirim email, jadi isi balasan tidak bisa menyuruhnya melakukan apa pun.

## Profil Karier Pribadi

Logikanya ada di `backend/app/personal.py` dan seluruhnya kode biasa, tanpa model.

- **Perkenalan:** pengguna baru diarahkan ke `/kenalan` untuk menjawab lima pertanyaan, satu per layar. Tiap jawaban langsung tersimpan di profil, sesi yang terputus bisa dilanjutkan, dan semuanya boleh dilewati. Untuk mengulang: `/tentang-saya`, lalu **Jawab satu per satu**.
- **Lima prioritas:** gaji, lokasi dan cara kerja, perkembangan karier, keseimbangan hidup, bidang perusahaan. Jawaban lima pertanyaan memberi bobot dasar. Perilaku (lowongan yang dipilih atau dilewati, keputusan di simulator) menggeser paling banyak 0,15 per kejadian dan 0,6 secara total, jadi tidak bisa mengalahkan prioritas utama yang dijawab langsung.
- **Dua angka terpisah:** skor CV dan batas 90% tidak berubah. "Cocok untuk Anda" hanya mengurutkan lowongan yang sudah lolos. "Hampir cocok" tetap urut menurut skor CV.
- **Data yang tidak ada di iklan** tidak ikut dihitung. Bila yang tersedia kurang dari 40% bobot, angkanya tidak ditampilkan.
- **Surat** mengikuti gaya yang dijawab, atau yang terlihat dari suntingan. Dengan Gemini, dua surat terakhir yang disunting dikirim sebagai contoh gaya.
- **Kendali** ada di halaman `/tentang-saya`: lihat asal tiap bobot, hapus satu pelajaran, matikan, atau mulai dari nol.
- **Bidang perusahaan** berasal dari daftar `INDUSTRIES`. Tambahkan perusahaan baru di sana juga, selain di `companies.json`.

## Semua fitur gratis

`ALL_FEATURES_FREE=true` (bawaan) membuka Apply semua dan simulator tanpa bayar. Isi `false` di `backend/.env` lalu mulai ulang backend untuk mengaktifkan lagi batas dan paywall.

## Naskah demo (sekitar 3 menit)

Naskah ini memakai `JOB_SOURCE=sample`.

1. Jawab lima pertanyaan perkenalan (muncul sekali untuk pengguna baru). Di beranda, tekan **Coba dengan CV contoh**. Kartu Karier terisi dan mendapat cap "Terbaca".
2. Periksa ringkasan jawaban perkenalan, lalu tekan **Cari pekerjaan**. Tunjukkan "cocok untuk Anda" dan urutannya. Buka **Lihat alasan** pada satu lowongan untuk menunjukkan rincian skor.
3. Centang 2 sampai 3 lowongan, lalu tekan **Simulasikan**. Dengan `ALL_FEATURES_FREE=false`, layar pembayaran simulasi muncul lebih dulu.
4. Geser gaji atau jam kerja, lalu jalani ceritanya.
5. Kembali, tekan **Pilih semua**, lalu **Tulis lamaran**. Tunjukkan bahwa surat bisa diubah.
6. Tekan **Kirim**, lalu buka **Lacak lamaran**. Balasan HR simulasi mulai masuk dalam waktu kurang dari satu menit.

Untuk menunjukkan ringkasan WhatsApp, aktifkan nomor di Pengaturan sebelum langkah 6.

## Pengujian

```powershell
cd backend; uv run pytest -q
```

```powershell
cd frontend; npm run typecheck; npm run lint
```

## Batasan

- PWA tidak bisa membuat widget di home screen. Gantinya kartu status di beranda, web push, dan WhatsApp.
- Login memakai akun demo per browser. Tambahkan login sungguhan dan pembatasan laju sebelum dibuka untuk umum.
- Biaya hidup per kota adalah estimasi kasar untuk demo, bukan data resmi.
- Semua perusahaan pada mode `sample` fiktif dan memakai domain `.example`.
- Rilis publik dengan akses baca Gmail memerlukan verifikasi Google.

Data contoh dan ikon dibuat ulang dengan `uv run python scripts/generate_data.py` dan `scripts/generate_icons.py` di `backend`.
