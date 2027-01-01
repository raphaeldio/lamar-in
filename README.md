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

Semua panel adalah kaca di depan latar gradien yang diam. Paletnya Bluebonnet `#1400C3`, Warm White `#F8F2D8`, dan Blaze Orange `#FF4E02`.

- `frontend/src/theme/index.ts`: warna, huruf, jarak, dan pilihan tema terang/gelap.
- `frontend/src/theme/glass.css`: bahan kaca, kilau, dan gerakan (khusus web).
- `frontend/src/theme/reveal.web.ts`: tema baru membuka sebagai lingkaran dari tombolnya. Langsung berganti bila pengguna mengurangi gerakan.
- `frontend/src/components/Backdrop.web.tsx`: latar diam, ditambah kilau panel dan kemiringan Kartu Karier yang mengikuti kursor. Warna latarnya ada di `.backdrop` pada `glass.css`.
- `frontend/src/components/Lens.web.tsx`: pembiasan tepi bilah navigasi. Hanya tampil di Chrome dan Edge; browser lain memakai kaca buram biasa.

## Mengaktifkan layanan nyata

Salin `backend/.env.example` menjadi `backend/.env`, isi yang diperlukan, lalu mulai ulang backend. Tiap layanan aktif sendiri-sendiri.

| Layanan | Isian | Catatan |
|---|---|---|
| Gemini | `GEMINI_API_KEY` | Dari Google AI Studio. Sesuaikan `GEMINI_MODEL` bila akun Anda memakai nama model lain. Bila model itu penuh, aplikasi pindah ke `GEMINI_FALLBACK_MODELS`. |
| Gmail | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `EMAIL_OVERRIDE_TO` | Aktifkan Gmail API, buat OAuth client tipe Web, daftarkan `http://localhost:8000/api/gmail/callback`, dan tambahkan akun demo sebagai test user. |
| Midtrans | `MIDTRANS_SERVER_KEY` | Hanya sandbox. Alamat produksi tidak ada di kode. |
| WhatsApp | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | Pesan bebas hanya sampai bila penerima baru saja mengirim pesan ke nomor bisnis. Selain itu, isi `WHATSAPP_TEMPLATE` dengan template yang sudah disetujui. |
| Jooble | `JOOBLE_API_KEY`, `JOOBLE_HOST` | Opsional, menambah lowongan di luar papan karier resmi. `jooble.org` hampir tidak memuat lowongan Indonesia; isi `id.jooble.org` bila kunci Anda diterima di sana. Syaratnya sering tidak lengkap, jadi skor 90% jarang tercapai. |

Saat memakai hasil build di port 8000 dengan Gmail, isi `FRONTEND_URL=http://localhost:8000` supaya Anda kembali ke aplikasi setelah memberi izin.

**Pengaman email.** Selama `DEMO_MODE=true`, semua lamaran lewat Gmail dialihkan ke `EMAIL_OVERRIDE_TO`. Bila alamat itu kosong, Gmail tidak aktif. Mengubahnya menjadi `false` membuat email benar-benar terkirim ke perusahaan.

## Sumber lowongan

Dengan `JOB_SOURCE=live` (bawaan), lowongan berasal dari API publik Greenhouse, Lever, SmartRecruiters, dan Ashby, yaitu sistem yang dipakai perusahaan untuk situs karier mereka. Daftar perusahaannya ada di `backend/app/data/companies.json`; tambahkan baris untuk memperluasnya. Data disimpan 6 jam di `backend/var/jobs_cache.json`, dan iklan yang berumur lebih dari setahun dibuang.

- **LinkedIn dan JobStreet** tidak dipakai karena tidak menyediakan API pencarian lowongan untuk umum.
- **Papan ini tidak memuat email HR** dan tidak menerima lamaran dari pihak luar. Agent menyiapkan suratnya, lalu pengguna mengirim lewat formulir perusahaan. Lamaran tercatat sebagai "Perlu tindakan".
- **Iklan dari pengguna.** Di layar hasil, **Tambah lowongan sendiri** menerima teks iklan dari Instagram, Telegram, atau grup WhatsApp. Agent membaca posisi, syarat, dan email HR, memberi skor, lalu memasukkannya ke daftar yang sama. Ini satu-satunya lowongan di luar data contoh yang bisa dikirim lewat email dan dipantau balasannya.
- **Gaji** hampir tidak pernah dicantumkan, jadi angka awal simulator hanya contoh.

Dengan `JOB_SOURCE=sample`, aplikasi memakai 56 lowongan fiktif beralamat email `.example`. Pakai mode ini untuk mendemokan pengiriman sekaligus dan balasan HR.

## Alur pengguna

1. **Unggah CV** dari beranda. Agent langsung membacanya.
2. **Kenalan:** lima pertanyaan, dijawab selagi CV dibaca. Hanya untuk pengguna baru.
3. **Konfirmasi:** "Cari Data Analyst di Jakarta?" sudah terisi dari CV dan profil. Rincian CV, dokumen, dan prioritas dilipat. Menambah sertifikat di sini membuat dokumen dibaca ulang.
4. **Hasil:** lowongan 90% ke atas sudah tercentang. Bila tidak ada, agent menyarankan posisi lain. Simulator opsional dan membandingkan paling banyak tiga.
5. **Kirim:** email terkirim sekaligus setelah disetujui. Lamaran lewat situs dipandu satu per satu, juga di `/kirim`.
6. **Beranda:** kotak terbesar selalu menunjukkan satu langkah berikutnya.

Pencarian berikutnya mulai dari langkah 3 karena CV dan jawaban sudah tersimpan.

## Cara kerja agent

```
career     parse_documents → [konfirmasi profil] → search_jobs → score_jobs → personalize
           → [pilih lowongan] → check_entitlement → [paywall] → draft_applications
           → [setujui kiriman] → send_applications → notify
simulator  write_chapter → [pilihan] → write_chapter → ... → epilog
inbox      fetch → classify → update_status → notify
```

Pada konfirmasi profil, graph bisa kembali ke `parse_documents` bila pengguna menambah dokumen.

Kurung siku adalah `interrupt`: graph berhenti, tersimpan di SQLite, dan berlanjut setelah pengguna menjawab, termasuk setelah server dimulai ulang.

- **Skor** dihitung kode dari penilaian per kriteria: keterampilan 50, pengalaman 25, sertifikat 15, preferensi 10. Dibulatkan ke bawah.
- **Iklan yang ditempel** dibaca di `backend/app/services/posting.py`. Email tujuan hanya dipakai bila benar-benar tertulis di iklan, jadi model tidak bisa mengarang alamat. Iklan yang menyebut biaya diberi peringatan, dan iklan tetap ikut saat pencarian diulang. Paling banyak 10 per pencarian.
- **Batas 5 gratis** diperiksa di server, dan sedang dimatikan oleh `ALL_FEATURES_FREE=true`.
- **Pengiriman** hanya terjadi di `send_applications`, sesudah persetujuan. Tiap lamaran diklaim sekali di database. Bila hasilnya tidak pasti, statusnya "Perlu dicek" dan tidak dikirim ulang otomatis.
- **Angka simulator** dihitung di `backend/app/simulation.py`. Model hanya menulis cerita, dan efek tiap pilihan dibatasi rentangnya.
- **Graph inbox** tidak punya jalur untuk mengirim email, jadi isi balasan tidak bisa menyuruhnya melakukan apa pun.

## Profil Karier Pribadi

Logikanya ada di `backend/app/personal.py` dan seluruhnya kode biasa, tanpa model.

- **Perkenalan:** setelah mengunggah CV, pengguna baru menjawab lima pertanyaan di `/kenalan`, satu per layar. Tiap jawaban langsung tersimpan di profil, sesi yang terputus bisa dilanjutkan, dan semuanya boleh dilewati. Untuk mengulang: `/tentang-saya`, lalu **Jawab satu per satu**.
- **Lima prioritas:** gaji, lokasi dan cara kerja, perkembangan karier, keseimbangan hidup, bidang perusahaan. Jawaban lima pertanyaan memberi bobot dasar. Perilaku (lowongan yang dipilih atau dilewati, kecuali bila centang bawaan dibiarkan apa adanya, keputusan di simulator) menggeser paling banyak 0,15 per kejadian dan 0,6 secara total, jadi tidak bisa mengalahkan prioritas utama yang dijawab langsung.
- **Dua angka terpisah:** skor CV dan batas 90% tidak berubah. "Cocok untuk Anda" hanya mengurutkan lowongan yang sudah lolos. "Hampir cocok" tetap urut menurut skor CV.
- **Data yang tidak ada di iklan** tidak ikut dihitung. Bila yang tersedia kurang dari 40% bobot, angkanya tidak ditampilkan.
- **Format surat** baku dan disusun kode (`backend/app/letter.py`): tanggal, tujuan, salam, asal informasi dan posisi, biodata, pengalaman, keahlian, lampiran, harapan, terima kasih, dan nama. Gemini hanya menulis alasan, keahlian, dan harapan. Biodata yang kosong tidak ditulis, dan tidak dikirim ke Gemini.
- **Surat** mengikuti gaya yang dijawab, atau yang terlihat dari suntingan. Dengan Gemini, dua surat terakhir yang disunting dikirim sebagai contoh gaya.
- **Kendali** ada di halaman `/tentang-saya`: lihat asal tiap bobot, hapus satu pelajaran, matikan, atau mulai dari nol.
- **Bidang perusahaan** berasal dari daftar `INDUSTRIES`. Tambahkan perusahaan baru di sana juga, selain di `companies.json`.

## Semua fitur gratis

`ALL_FEATURES_FREE=true` (bawaan) membuka Apply semua dan simulator tanpa bayar. Isi `false` di `backend/.env` lalu mulai ulang backend untuk mengaktifkan lagi batas dan paywall.

## Naskah demo (sekitar 3 menit)

Naskah ini memakai `JOB_SOURCE=sample`.

1. Di beranda, tekan **Coba dengan CV contoh**, lalu jawab lima pertanyaan. Kartu Karier mendapat cap "Terbaca" sementara Anda menjawab.
2. Tunjukkan bahwa posisi, kota, dan cara kerja sudah terisi, lalu tekan **Cari pekerjaan**.
3. Lowongan yang cocok sudah tercentang. Buka **Lihat alasan** pada satu lowongan untuk menunjukkan rincian skor.
4. Tekan **Bandingkan 3 teratas**, geser gaji atau jam kerja, lalu jalani ceritanya. Dengan `ALL_FEATURES_FREE=false`, layar pembayaran simulasi muncul lebih dulu.
5. Kembali, tekan **Tulis lamaran**. Tunjukkan bahwa surat bisa diubah, lalu tekan **Kirim**.
6. Ikuti panduan untuk lamaran lewat situs, lalu buka beranda. Balasan HR simulasi masuk dalam waktu kurang dari satu menit dan mengubah langkah berikutnya.

Untuk menunjukkan ringkasan WhatsApp, aktifkan nomor di Pengaturan sebelum langkah 6.

## Pengujian

```powershell
cd backend; uv run pytest -q
```

```powershell
cd frontend; npm run typecheck; npm run lint
```

## Batasan

- PWA tidak bisa membuat widget di home screen. Gantinya kotak langkah berikutnya di beranda, web push, dan WhatsApp.
- Login memakai akun demo per browser. Tambahkan login sungguhan dan pembatasan laju sebelum dibuka untuk umum.
- Biaya hidup per kota adalah estimasi kasar untuk demo, bukan data resmi.
- Semua perusahaan pada mode `sample` fiktif dan memakai domain `.example`.
- Rilis publik dengan akses baca Gmail memerlukan verifikasi Google.

Data contoh dan ikon dibuat ulang dengan `uv run python scripts/generate_data.py` dan `scripts/generate_icons.py` di `backend`.
