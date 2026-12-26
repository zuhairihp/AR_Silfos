# Panduan Menerbitkan Silfosing 3D ke GitHub & GitHub Pages (HTTPS Percuma)

Dokumen ini menerangkan langkah demi langkah untuk memuat naik projek **Silfosing 3D** ke GitHub dan mengaktifkan **GitHub Pages** supaya anda mendapat pautan **HTTPS percuma** yang boleh dibuka terus pada **PC, iPad, dan Android Tablet (termasuk Mod Kamera AR & Giroskop)**.

---

## Cara 1: Paling Mudah — Muat Naik Terus di Laman Web GitHub (Tanpa Perlu Pasang Git)

### Langkah 1: Cipta Repositori Baharu di GitHub
1. Log masuk ke [https://github.com](https://github.com).
2. Klik butang **`+`** di penjuru kanan atas → pilih **New repository**.
3. Masukkan maklumat berikut:
   - **Repository name:** `silfosing-3d-sim` *(atau nama pilihan anda)*
   - **Description:** `Simulator Kimpalan Silfosing 3D & AR untuk Paip Kuprum (HVAC/R)`
   - Pilih **Public** *(diperlukan untuk GitHub Pages percuma)*.
   - **Jangan** tandakan *Add a README file* (kerana kita sudah sediakan `README.md`).
4. Klik **Create repository**.

### Langkah 2: Muat Naik Semua Fail Projek
1. Di halaman repositori baharu anda, klik pautan **uploading an existing file**.
2. Buka folder projek di Windows Explorer:
   `C:\Users\zuhai\.gemini\antigravity\scratch\silfosing-3d-sim`
3. Pilih **SEMUA** fail dan folder di dalamnya (`index.html`, `styles.css`, folder `js/`, `README.md`, `.nojekyll`, `.gitignore`, `LICENSE`, `start-server.ps1`, `mula-simulasi.bat`, `PANDUAN_GITHUB_PAGES.md`) lalu **seret dan lepaskan (*drag & drop*)** ke ruangan muat naik GitHub.
   > **Penting:** Pastikan folder `js/` dimuat naik sekali bersama semua fail `.js` di dalamnya (`arManager.js`, `audioEngine.js`, `main.js`, `scene3d.js`, `shaders.js`, `simulationEngine.js`, `uiController.js`).
4. Tunggu sehingga semua fail selesai dimuat naik, kemudian di bawah bahagian *Commit changes*, tulis:
   `Terbit versi awal Simulator Silfosing 3D & AR`
5. Klik **Commit changes**.

### Langkah 3: Aktifkan GitHub Pages (Untuk Dapat Pautan Web HTTPS)
1. Dalam repositori anda, klik tab **Settings** (di bar atas repositori).
2. Di menu sebelah kiri, klik **Pages**.
3. Di bawah bahagian **Build and deployment**:
   - **Source:** Pilih **Deploy from a branch**
   - **Branch:** Pilih **`main`** dan folder **`/ (root)`**, kemudian klik **Save**.
4. Tunggu **1 hingga 2 minit** dan muat semula halaman *Settings → Pages*.
5. Pautan laman web langsung anda akan muncul di bahagian atas seperti:
   `https://<nama-pengguna-anda>.github.io/silfosing-3d-sim/`

---

## Cara 2: Guna Git Command Line (Jika Git Sudah Terpasang di PC)

Buka PowerShell atau Terminal di dalam folder projek (`C:\Users\zuhai\.gemini\antigravity\scratch\silfosing-3d-sim`) dan jalankan arahan berikut (gantikan `<USERNAME>` dengan nama pengguna GitHub anda):

```powershell
git init
git add .
git commit -m "Terbit versi awal Simulator Silfosing 3D & AR"
git branch -M main
git remote add origin https://github.com/<USERNAME>/silfosing-3d-sim.git
git push -u origin main
```

Selepas `git push` berjaya, aktifkan **Settings → Pages → Branch: `main` / `(root)` → Save** seperti dalam Langkah 3 di atas.

---

## Semakan Selepas Diterbitkan (Uji di Tablet)
1. Buka pautan `https://<USERNAME>.github.io/silfosing-3d-sim/` di **iPad (Safari)** atau **Android Tablet (Chrome)**.
2. Pilih **Mod Augmented Reality (AR)** pada skrin mula dan benarkan akses **Kamera** (dan **Giroskop** jika diminta di iPad).
3. Halakan kamera ke atas meja dan cuba panaskan paip kuprum serta suap rod Sil-Fos menggunakan kawalan *multi-touch*!
