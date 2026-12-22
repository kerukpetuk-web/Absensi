# HadirSantri, aplikasi absensi santri berbasis web

Sistem berbasis **Node.js**, tanpa paket pihak ketiga. Login diperiksa di server, sandi disimpan dalam bentuk hash `scrypt` dengan salt berbeda setiap akun, dan sesi menggunakan cookie HttpOnly.

## Menggunakan aplikasi secara offline
- Buka aplikasi dan masuk saat online setidaknya sekali pada setiap perangkat/browser. Aplikasi memasang service worker dan menyimpan antarmuka serta data terakhir yang dimuat di perangkat tersebut.
- Pada Windows, Android, dan iPhone/iPad gunakan browser modern. Untuk instalasi seperti aplikasi, gunakan **Install app / Add to Home Screen** jika tersedia. Service worker dan kamera memerlukan HTTPS, kecuali `localhost`.
- Data santri dan absensi yang dibuat atau diedit saat offline disimpan di perangkat, lalu dikirim ke server berurutan saat koneksi kembali. Status koneksi di bagian atas menunjukkan jumlah perubahan yang menunggu sinkronisasi. Jangan hapus data situs/browser sebelum status kembali tersinkron.
- Kartu barcode santri baru sebaiknya dicetak setelah sinkronisasi selesai agar kode yang dicetak sesuai dengan data server, terutama jika perangkat lain juga menambah santri saat Anda offline.
- Akun/password dan pengaturan identitas memerlukan koneksi server; fitur tersebut tetap tersedia saat online. Login offline hanya dapat dilakukan untuk akun yang sebelumnya berhasil login di perangkat itu.
- Data offline tersimpan lokal di browser dan tidak dibagikan antarperangkat sampai tersinkron. Lakukan backup server seperti biasa; cache offline bukan pengganti backup database.

## Edisi satu file HTML
- Buka `HadirSantri-mandiri.html` langsung di browser; tidak perlu Node.js/server atau koneksi internet. Seluruh fitur data santri, absensi, kartu barcode, pengaturan, dan akun bekerja pada perangkat tersebut.
- Data dan akun hanya tersimpan di penyimpanan browser perangkat itu. Edisi mandiri tidak menyinkronkan data dengan server atau perangkat lain; data hilang jika penyimpanan browser dihapus.
- Login mandiri adalah perlindungan dasar pada perangkat, bukan pengganti autentikasi server. Jangan gunakan pada perangkat bersama atau tidak tepercaya.
- Akun awal edisi mandiri: username `ahmad hilmi`, password `4hmad01#`. Petunjuk login juga tampil pada halaman masuk; ubah password segera melalui **Pengaturan & Akun**.
- Admin edisi mandiri dapat mengunduh dan memulihkan backup JSON melalui **Pengaturan & Akun**. Backup memuat daftar santri, riwayat absensi, identitas lembaga, akun, dan hash password; pemulihan mengganti seluruh data lokal. Simpan file dengan aman.
- Di Android, buka file yang sudah diunduh dari aplikasi Files/Downloads, bukan pratinjau WhatsApp. Pada menu **Scan Barcode**, gunakan **Foto Barcode** untuk membuka kamera sistem; izin kamera video langsung dapat diblokir browser ketika file dibuka dengan alamat `file://`. Pastikan barcode fokus, cukup terang, dan memenuhi foto.

## Menjalankan di Windows
1. Instal **Node.js 20 atau yang lebih baru**.
2. Ekstrak folder ZIP ini.
3. Jalankan `MULAI_WINDOWS.bat`. Jika browser terbuka lebih dahulu, refresh setelah server menyala.
4. Atau buka Terminal di folder ini, jalankan `npm start`, lalu buka `http://localhost:3000`.

## Akun awal
Empat akun sesuai permintaan pengguna telah dibuat sebagai akun awal pada pemakaian pertama. **Ahmad Hilmi adalah administrator; Tari, Amrul, dan Icaq adalah petugas**. Gunakan informasi username/password yang telah ditentukan pada permintaan awal, lalu **segera ganti semua password dari menu Pengaturan & Akun**, karena kredensial awal tercantum dalam source code proyek. Petugas bisa mengganti username/password sendiri. Admin bisa membuat/menghapus akun dan mengubah logo/identitas. Batas akun: 12.

## Cara menggunakan
- **Data Santri -> Tambah Santri:** isi NIS, nama, kelas. Sistem otomatis mengeluarkan kode barcode unik numerik 9 digit (Code 39), yang tetap sama ketika data santri diedit.
- **Kartu:** tombol Kartu membuka preview dan Cetak Kartu (atau cetak ke PDF melalui browser).
- **Scan Barcode:** aktifkan kamera jika didukung oleh browser, atau klik kolom input lalu gunakan scanner USB yang bertindak seperti keyboard (atau ketik kode/NIS manual). Saat klik Catat Kehadiran / tekan Enter, server menyimpan tanggal dan jam WITA.
- **Rekap Absensi:** pilih tanggal lalu ekspor CSV.
- **Pengaturan:** ubah nama lembaga, alamat dan logo JPG/PNG, serta akun.

## Batasan penting
- Mode awal hanya mendengarkan di `127.0.0.1:3000`, **hanya bisa diakses dari komputer server itu sendiri**. Data bersama lintas perangkat membutuhkan server Node.js yang berjalan terus dan deployment HTTPS, bukan sekadar mengunggah file ke GitHub Pages.
- Untuk mengakses dari ponsel atau perangkat lain, jalankan server pada komputer yang dapat dijangkau di jaringan lalu letakkan di balik HTTPS reverse proxy. Buka URL HTTPS itu dan login terlebih dahulu pada setiap perangkat agar aplikasi dan data terakhir tersimpan untuk penggunaan offline.
- Kamera video langsung membutuhkan izin pengguna serta **HTTPS atau localhost**. Pada edisi HTML mandiri/file lokal, Android dapat memblokir akses video langsung; gunakan tombol **Foto Barcode** untuk membuka kamera ponsel dan membaca Code 39 dari foto. Foto perlu fokus, cukup terang, dan barcode terlihat utuh. Jika tetap gagal, gunakan scanner USB atau input manual.
- Barcode **bukan alat bukti identitas yang aman**: kartu dapat disalin, petugas harus memantau pemindaian.
- Untuk satu santri, pencatatan dengan status Hadir dibatasi satu kali per tanggal WITA; tidak merekam Sakit/Izin/Alpa.
- Jam dan tanggal bersumber dari server dengan zona `Asia/Makassar` (WITA UTC+8), bukan jam pada perangkat pemindai.
- Database berada di `data/database.json`, berisi data pribadi siswa. Folder `data/` sudah di `.gitignore`. Jangan pernah upload database, foto, daftar siswa, atau backup ke repository publik.
- Untuk penerapan di internet, gunakan layanan Node.js dengan HTTPS/reverse proxy, akses admin, backup terenkripsi, perlindungan sistem operasi, dan pemeriksaan keamanan tambahan. Kata sandi awal harus diganti lebih dahulu.
- Backup secara berkala dengan menyalin database saat server **dimatikan** untuk menghindari backup tidak konsisten. Restore dengan server dimatikan juga.
- Belum dilaksanakan audit keamanan produksi, serta kamera/pemindai fisik perlu diuji pada perangkat yang akan dipakai.
