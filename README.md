# Silfosing 3D — Simulator Kimpalan Loyang Paip Kuprum (3D & AR)

Simulator web interaktif **3D & Augmented Reality (AR)** untuk latihan amali **kimpalan loyang / silfosing (*oxy-acetylene copper pipe brazing*)** bagi bidang Penyejukan & Penyamanan Udara (HVAC/R) dan TVET.

Dibina menggunakan **Three.js**, **Custom GLSL Shaders**, **Web Audio API**, dan **WebXR / Camera-Passthrough AR** — ringan, tiada *build step*, dan sedia dijalankan terus di komputer serta tablet (**iPad & Android**).

---

## Ciri-Ciri Utama

### 1. Aliran Latihan 5 Fasa SOP Lengkap
1. **Fasa 1 — Keselamatan (PPE) & Penyediaan Paip 3D:**
   - Senarai semak PPE (cermin mata kimpalan *shade-5*, sarung tangan kulit, apron, pengudaraan).
   - Penyediaan paip interaktif: kikis gerigis (*deburring*), gosok oksida (*emery cloth* menukar rupa kuprum kusam kepada berkilat), pemasangan sambungan (*fit-up* animasi), dan opsyen bonus **Nitrogen Purging**.
2. **Fasa 2 — Silinder Gas & Pelarasan Regulator:**
   - Buka injap silinder Oksigen ($O_2$) & Asetilena ($C_2H_2$) dan laras tekanan kerja dengan jarum tolok 3D bergerak.
   - Pengesanan bahaya tekanan Asetilena melebihi had selamat (`> 1.0 bar`).
3. **Fasa 3 — Pencucuhan & Pelarasan Nyalaan Api:**
   - Pencucuhan menggunakan **Spark Lighter** dengan percikan 3D.
   - Perubahan visual kon api dan audio sintetik masa nyata: **Api Pengkarbonan → Api Neutral (Sasaran) → Api Pengoksidaan**.
4. **Fasa 4 — Simulasi Pemanasan & Silfosing 360°:**
   - **Enjin Haba 2D (`48 × 36` sel) + Custom GLSL Shader:** Perubahan warna kuprum mengikut suhu sebenar hingga **merah ceri (`645°C–780°C`)** dan amaran cair/berlubang (*burn-through* `> 1060°C`).
   - **Kumai Cekung Kapilari (*Continuous Concave Meniscus Shader*):** Lelehan perak cair mengalir rata pada sudut 90° sambungan (manakala suhu terlalu sejuk `< 630°C` menghasilkan *cold joint*).
   - **Mod X-Ray:** Menjadikan soket luar separa lutsinar untuk melihat penembusan kapilari di dalam celahan sambungan.
   - **Pengesanan *Backfire*:** Amaran & bunyi letupan balik jika muncung api terlalu rapat (`< 2.5 mm`).
5. **Fasa 5 — Penutupan SOP, Ujian Kebocoran Buih Sabun 3D & Kad Skor:**
   - Semakan turutan tutup injap (**Asetilena dahulu**, kemudian **Oksigen**).
   - Ujian tekanan Nitrogen `15 bar` + semburan air sabun yang mengeluarkan **buih sabun 3D** tepat pada mana-mana zon yang belum kedap.
   - Laporan pemarkahan automatik berasaskan 5 kriteria rubrik (`100%`).

### 2. Pilihan Mod Paparan: 3D Bengkel & Augmented Reality (AR) Hibrid
- **Mod 3D Bengkel Penuh:** Bengkel kimpalan lengkap dengan meja bata tahan api, ragum paip, dan silinder gas 3D.
- **Mod AR Hibrid (iPad & Android):**
  - Menyokong **WebXR (`immersive-ar`)** secara natif pada Android Chrome (ARCore).
  - Menyokong **AR Kamera Langsung (*Camera-Passthrough*) + Sensor Giroskop** pada iPad Safari, Android, dan peranti berkamera.
  - Dilengkapi bar kawalan AR (*Giroskop ON/OFF*, *Skala AR*, *Pusat Semula*, dan suis tukar ke 3D).

### 3. Mod Latihan & Mod Ujian (*Exam Mode*)
- **Mod Latihan:** Memaparkan bacaan suhu masa nyata, label jenis api, gelang panduan sambungan, dan rujukan pantas api neutral.
- **Mod Ujian:** Menyembunyikan bacaan suhu & label api supaya pelajar menilai sendiri berdasarkan warna merah ceri logam dan bunyi nyalaan.

---

## Panduan Kawalan

| Tindakan | Komputer (Tetikus & Papan Kekunci) | Tablet (iPad / Android Skrin Sentuh) |
| :--- | :--- | :--- |
| **Gerak Sumpitan Api** | Gerakkan tetikus di ruang 3D | Seret **1 jari** pada skrin |
| **Suap Rod Sil-Fos** | Tahan **Klik Kiri** atau kekunci `Space` | Tahan butang oren **SUAP ROD SIL-FOS** (ibu jari) |
| **Laras Jarak Api (mm)** | **Skrol Tetikus** atau kekunci `W` / `S` | **Cubit (*pinch*) 2 jari** atau guna slaid jarak |
| **Pusing Kamera 360°** | **Seret Klik Kanan**, kekunci `A` / `D`, atau butang sudut | **Seret 2 jari**, butang `0°/90°/180°/270°`, atau Giroskop AR |

---

## Struktur Fail Projek

```text
silfosing-3d-sim/
├── index.html                 # Struktur aplikasi, HUD 5 fasa & modal pilihan 3D/AR
├── styles.css                 # Gaya bengkel gelap responsif PC & Tablet
├── js/
│   ├── simulationEngine.js    # Fizik haba 2D, kapilari 360°, SOP keselamatan & rubrik skor
│   ├── shaders.js             # Custom GLSL Shaders (Haba Kuprum, Api, Kumai Cekung Sil-Fos)
│   ├── scene3d.js             # Ruang 3D Three.js, multi-touch, partikel percikan & buih sabun
│   ├── arManager.js           # Pengurus AR Hibrid (WebXR + Camera-Passthrough + Giroskop)
│   ├── audioEngine.js         # Pensintesis bunyi Web Audio API (tanpa fail audio luar)
│   ├── uiController.js        # Kawalan UI, peta liputan 360° & kad laporan skor
│   └── main.js                # Titik mula aplikasi
├── start-server.ps1           # Pelayan HTTP tempatan Windows PowerShell (tanpa Node/Python)
├── mula-simulasi.bat          # Pelancar 1-klik untuk Windows
├── .nojekyll                  # Membolehkan GitHub Pages menyajikan fail statik terus
├── .gitignore                 # Senarai fail diabaikan Git
├── PANDUAN_GITHUB_PAGES.md    # Panduan langkah demi langkah terbit ke GitHub Pages (HTTPS)
└── LICENSE                    # Lesen MIT
```

---

## Cara Menjalankan Secara Tempatan (Windows)
1. Klik dua kali pada `mula-simulasi.bat` (akan membuka `http://localhost:8080` secara automatik), **atau**
2. Buka terus `index.html` menggunakan pelayar moden (Chrome, Edge, Safari, Firefox).

> **Nota untuk AR di Tablet:** Pelayar web memerlukan sambungan **HTTPS** untuk akses kamera & giroskop. Terbitkan projek ini secara percuma menggunakan **GitHub Pages** (rujuk [PANDUAN_GITHUB_PAGES.md](PANDUAN_GITHUB_PAGES.md)) untuk mendapatkan pautan `https://` bagi kegunaan di iPad & Android Tablet.

---

## Lesen
Projek ini dilesenkan di bawah [Lesen MIT](LICENSE).
