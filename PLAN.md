# PLAN — profilnufat (nufat.id)

## Arsitektur
- **Hosting**: Netlify (auto-deploy dari branch `main` repo `github.com/tmminunion/profilnufat`).
- **Halaman App**:
  - `3dludo/index.html`: Landing page resmi **3D Ludo** (`id.nufat.ludo3d`) + logo resmi `3dludo/logo.png`.
  - `3dludo/privacy/index.html`: Kebijakan privasi bilingual (ID/EN).
  - `3dludo/delete-data/index.html`: Panduan penghapusan data & akun (ID/EN).
  - `kilara/index.html`: Landing page resmi bilingual (ID/EN) **Kilara** (`id.nufat.kilara`) + ikon resmi `kilara/logo.png` (512×512), tipografi kristal `kilara/title.png`, dan maskot Wayang Kertas `kilara/kila.png`.
  - `kilara/privacy/index.html`: Kebijakan privasi bilingual (ID/EN) untuk Google Play Store (100% offline, tanpa iklan, tanpa pelacak, ramah semua umur).
  - `kilara/delete-data/index.html`: Panduan penghapusan data lokal bilingual (ID/EN) untuk Google Play Data Safety.
  - `gangsing/index.html`: Landing page resmi bilingual (ID/EN) **Gasing Nusantara** (`id.nufat.gasingnusantara`) + ikon resmi `gangsing/logo.png` (512×512 full-bleed Surya Majapahit) & ilustrasi gelanggang 3D Sculta `gangsing/showcase.png` (960×640).
  - `gangsing/privacy/index.html`: Kebijakan privasi bilingual (ID/EN) untuk Google Play Store (100% offline, tanpa iklan, tanpa pelacak, ramah semua umur).
  - `gangsing/delete-data/index.html`: Panduan penghapusan data lokal bilingual (ID/EN) untuk Google Play Data Safety.
  - `apps/style.css`: Stylesheet bersama untuk halaman aplikasi `nufat.id`.
  - `book/index.html`: Flipbook interaktif `nufat.id/book/<id>` (`StPageFlip` mode 2 halaman + custom **True Paper-Curl / Roll engine** 60fps maju & mundur dengan exact half-plane `clip-path`, refleksi cermin sisi belakang kertas, silinder roll highlight, bayangan jatuh 2 sisi, pre-decode tetangga, dan audio gesekan kertas WebAudio).

## Keputusan Desain Branding 3D Ludo
- Logo `3dludo/logo.png` berukuran **512×512 px** format PNG teroptimasi (~256 KB, jauh di bawah batas 1 MB Google Cloud OAuth).
- Desain minimalis 3D dadu putih-emas + 4 ubin warna Ludo + tipografi **3D LUDO** di latar navy-indigo agar unik, bersih, dan konsisten antara halaman web `https://nufat.id/3dludo/` dan Google Cloud OAuth Branding.
