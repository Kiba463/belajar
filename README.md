# Fahri Kurniawan (kiba) — Biography & KibaAI

Halaman biografi personal bergaya Liquid Glass untuk **Fahri Kurniawan (kiba)** (Mahasiswa Teknik Informatika UNU Yogyakarta) lengkap dengan halaman **KibaAI** yang berjalan di atas **Vercel Serverless Functions**.

Pengunjung cukup membuka URL situs di browser—tidak perlu menjalankan perintah lokal atau menyentuh terminal.

## Struktur Proyek
- `index.html` & `style.css`: Halaman biografi utama, tema terang/gelap, dan tautan profil (Instagram & Steam).
- `chat.html` & `chat.css`: Antarmuka obrolan **KibaAI** dengan sapaan pembuka, prioritas konteks biografi, *counter* di luar konteks, dan eskalasi balasan.
- `api/_openrouter.js`: Logika *failover* otomatis antar API key OpenRouter, *cooldown* saat limit/kuota, *rate limit* per IP, pengecekan `ALLOWED_ORIGINS`, dan timeout.
- `api/kiba-chat.js`: Endpoint `POST /api/kiba-chat` untuk Vercel.
- `api/health.js`: Endpoint `GET /api/health`.
- `vercel.json`: Header keamanan dasar.
- `server.mjs`: Opsional, hanya untuk simulasi lokal bila diperlukan.

## Deploy ke Vercel
1. Impor repository `Kiba463/belajar` ke Vercel.
2. Isi **Environment Variables** di dashboard Vercel:
   - `OPENROUTER_API_KEY_PRIMARY`: API key utama OpenRouter.
   - `OPENROUTER_API_KEY_BACKUP`: API key cadangan OpenRouter.
   - `OPENROUTER_MODEL`: Model OpenRouter (default: `openrouter/free`).
   - `ALLOWED_ORIGINS`: Daftar origin yang diizinkan (contoh: `https://nama-project.vercel.app`).
3. Deploy dan verifikasi `https://<domain-kamu>/api/health` serta `/chat.html`.

## Pengembangan Lokal (Opsional)
```bash
node --env-file=.env server.mjs
```

## Catatan Keamanan
- Jangan pernah meng-commit `.env` atau menaruh API key di sisi klien.
- Rotasi API key di dashboard OpenRouter apabila key pernah tertulis di chat atau log.
