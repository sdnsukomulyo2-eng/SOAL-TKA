import { hashPassword } from './auth.ts';
import { db } from './db.ts';
import { gradeAndFinalizeSession } from './scoring.ts';

interface SeedQuestionSpec {
  code: string;
  subjectCode: 'BIN' | 'MAT';
  materialCode: string;
  submaterial: string;
  competency: string;
  type: 'pg' | 'pgk_multi' | 'pgk_kategori' | 'menjodohkan';
  difficulty: 'mudah' | 'sedang' | 'sulit';
  cognitive: 'L1_pemahaman' | 'L2_penerapan' | 'L3_penalaran';
  stimulusKey?: string;
  questionText: string;
  explanation: string;
  options: Array<{
    key: string;
    text: string;
    isCorrect: boolean;
    correctCategory?: string;
    categoryLabel?: string;
  }>;
}

export function seedDemoDataIfEmpty(): void {
  const userCount = (db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number }).cnt;
  if (userCount > 0) {
    return;
  }

  const demoPasswordHash = hashPassword('tka2026');

  const tx = db.transaction(() => {
    // 1. School
    const schoolRes = db
      .prepare(
        `INSERT INTO schools (name, npsn, address, district, province, principal_name, academic_year, default_min_score, allow_parent_access, scoring_formula)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'SD Negeri Sukomulyo 02',
        '20512345',
        'Jl. Pendidikan No. 14, Sukomulyo',
        'Kec. Sukomulyo',
        'Jawa Timur',
        'Drs. H. Ahmad Fauzi, M.Pd.',
        '2026/2027',
        75,
        1,
        'weighted_exact'
      );
    const schoolId = Number(schoolRes.lastInsertRowid);

    // 2. Users: 1 Admin, 2 Guru, 10 Siswa, 1 Orang Tua
    const insertUser = db.prepare(
      `INSERT INTO users (username, email, password_hash, full_name, role, avatar_color, is_active, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, 1, 1)`
    );

    const adminUserId = Number(
      insertUser.run('admin', 'admin@sdnsukomulyo2.sch.id', demoPasswordHash, 'Ibu Ratna Dewi, S.Pd.', 'admin', '#1D4ED8').lastInsertRowid
    );

    const guru1UserId = Number(
      insertUser.run('guru1', 'budi.santoso@sdnsukomulyo2.sch.id', demoPasswordHash, 'Pak Budi Santoso, S.Pd.', 'guru', '#0284C7').lastInsertRowid
    );
    const guru2UserId = Number(
      insertUser.run('guru2', 'sari.wulandari@sdnsukomulyo2.sch.id', demoPasswordHash, 'Ibu Sari Wulandari, S.Pd.', 'guru', '#059669').lastInsertRowid
    );

    const parentUserId = Number(
      insertUser.run('orangtua1', 'orangtua.ananda@sdnsukomulyo2.sch.id', demoPasswordHash, 'Bapak Hendro Pratama (Wali Ananda)', 'orang_tua', '#D97706').lastInsertRowid
    );

    // Teachers
    db.prepare('INSERT INTO teachers (user_id, school_id, nip, specialty) VALUES (?, ?, ?, ?)').run(
      guru1UserId,
      schoolId,
      '198405122010011004',
      'Guru Kelas 6 & Bahasa Indonesia'
    );
    db.prepare('INSERT INTO teachers (user_id, school_id, nip, specialty) VALUES (?, ?, ?, ?)').run(
      guru2UserId,
      schoolId,
      '198709212014022008',
      'Guru Matematika Kelas 6'
    );

    // Class 6A
    const classRes = db
      .prepare(
        `INSERT INTO classes (school_id, name, grade_level, academic_year, homeroom_teacher_id)
         VALUES (?, ?, 6, '2026/2027', ?)`
      )
      .run(schoolId, 'Kelas 6A', guru1UserId);
    const classId = Number(classRes.lastInsertRowid);

    // 10 Demo Students
    const demoStudents = [
      { u: 'siswa1', name: 'Ananda Pratama', nisn: '0134500101', color: '#2563EB', parent: parentUserId },
      { u: 'siswa2', name: 'Bintang Zahra', nisn: '0134500102', color: '#059669', parent: null },
      { u: 'siswa3', name: 'Citra Lestari', nisn: '0134500103', color: '#D97706', parent: null },
      { u: 'siswa4', name: 'Dimas Aditya', nisn: '0134500104', color: '#0284C7', parent: null },
      { u: 'siswa5', name: 'Eka Putri', nisn: '0134500105', color: '#7C3AED', parent: null },
      { u: 'siswa6', name: 'Fajar Nugroho', nisn: '0134500106', color: '#0D9488', parent: null },
      { u: 'siswa7', name: 'Gita Permata', nisn: '0134500107', color: '#E11D48', parent: null },
      { u: 'siswa8', name: 'Hendra Kusuma', nisn: '0134500108', color: '#2563EB', parent: null },
      { u: 'siswa9', name: 'Indah Cahyani', nisn: '0134500109', color: '#16A34A', parent: null },
      { u: 'siswa10', name: 'Joko Saputra', nisn: '0134500110', color: '#EA580C', parent: null },
    ];

    const studentIds: number[] = [];
    const insertStudent = db.prepare(
      `INSERT INTO students (user_id, class_id, nisn, student_number, parent_user_id, weekly_target, stars)
       VALUES (?, ?, ?, ?, ?, 4, ?)`
    );

    demoStudents.forEach((s, idx) => {
      const uid = Number(
        insertUser.run(s.u, `${s.u}@sdnsukomulyo2.sch.id`, demoPasswordHash, s.name, 'siswa', s.color).lastInsertRowid
      );
      const sid = Number(
        insertStudent.run(uid, classId, s.nisn, `6A-${String(idx + 1).padStart(2, '0')}`, s.parent, idx < 5 ? 6 : 2).lastInsertRowid
      );
      studentIds.push(sid);
    });

    // 3. Subjects
    const binSubjId = Number(
      db
        .prepare('INSERT INTO subjects (code, name, description) VALUES (?, ?, ?)')
        .run('BIN', 'Bahasa Indonesia', 'Literasi membaca teks informasi, sastra anak, simpulan, dan evaluasi bacaan kelas 6 SD/MI.')
        .lastInsertRowid
    );
    const matSubjId = Number(
      db
        .prepare('INSERT INTO subjects (code, name, description) VALUES (?, ?, ?)')
        .run('MAT', 'Matematika', 'Numerasi bilangan, pecahan, FPB & KPK, geometri bangun datar/ruang, pengukuran, dan interpretasi data kelas 6 SD/MI.')
        .lastInsertRowid
    );

    // 4. Materials
    const insertMaterial = db.prepare(
      `INSERT INTO materials (subject_id, code, name, submaterial, competency, description)
       VALUES (?, ?, ?, ?, ?, ?)`
    );

    const materialMap = new Map<string, number>();
    const materialsSeed = [
      { s: binSubjId, code: 'BIN-INF', name: 'Informasi Tersurat & Penting', sub: 'Teks Informasi & Sains Anak', comp: 'Menemukan informasi tersurat dan menilai kesesuaian informasi teks' },
      { s: binSubjId, code: 'BIN-IDE', name: 'Ide Pokok & Simpulan Bacaan', sub: 'Paragraf & Tujuan Penulis', comp: 'Menentukan ide pokok, hubungan antarparagraf, dan menyimpulkan isi bacaan' },
      { s: binSubjId, code: 'BIN-KATA', name: 'Makna Kata & Ungkapan', sub: 'Kosakata Kontekstual', comp: 'Menentukan makna kata, istilah, dan ungkapan sesuai konteks bacaan' },
      { s: binSubjId, code: 'BIN-SAS', name: 'Teks Sastra & Amanat', sub: 'Cerita Anak & Rakyat', comp: 'Memahami unsur cerita anak/rakyat dan menentukan amanat bacaan' },
      { s: binSubjId, code: 'BIN-TAB', name: 'Tabel, Diagram & Ilustrasi', sub: 'Literasi Multimodal', comp: 'Menafsirkan dan membandingkan informasi dari tabel atau ilustrasi teks' },

      { s: matSubjId, code: 'MAT-BIL', name: 'Bilangan Cacah & Operasi Hitung', sub: 'Operasi Campuran & Konteks Sehari-hari', comp: 'Menyelesaikan masalah operasi hitung bilangan cacah' },
      { s: matSubjId, code: 'MAT-PEC', name: 'Pecahan, Desimal & Persen', sub: 'Perbandingan & Operasi Pecahan', comp: 'Membandingkan, mengurutkan, dan menghitung pecahan, desimal, dan persen' },
      { s: matSubjId, code: 'MAT-FPB', name: 'Faktor, KPK & FPB', sub: 'Penerapan FPB dan KPK', comp: 'Menentukan FPB dan KPK untuk memecahkan masalah sehari-hari' },
      { s: matSubjId, code: 'MAT-GEO', name: 'Geometri & Pengukuran', sub: 'Bangun Datar, Bangun Ruang & Satuan Baku', comp: 'Menghitung keliling, luas, volume, visualisasi ruang, dan konversi satuan baku' },
      { s: matSubjId, code: 'MAT-DAT', name: 'Pengolahan & Interpretasi Data', sub: 'Tabel & Diagram Batang/Lingkaran', comp: 'Membaca, membandingkan, dan menafsirkan data pada tabel serta diagram' },
    ];

    for (const m of materialsSeed) {
      const mid = Number(insertMaterial.run(m.s, m.code, m.name, m.sub, m.comp, m.comp).lastInsertRowid);
      materialMap.set(m.code, mid);
    }

    // 5. Stimuli (Reading passages, tables, and visual diagrams)
    const insertStimulus = db.prepare(
      `INSERT INTO stimuli (subject_id, title, stimulus_type, content, table_json, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`
    );

    const stimuliIds = new Map<string, number>();

    const stimuliSeed: Array<{
      key: string;
      subj: number;
      title: string;
      type: 'text' | 'table' | 'mixed';
      content: string;
      tableJson?: string;
      by: number;
    }> = [
      {
        key: 'BIN_STIM_1',
        subj: binSubjId,
        title: 'Kebun Apotek Hidup Sekolah Kami',
        type: 'text',
        content:
          'Setiap Jumat pagi, siswa kelas 6 SD Negeri Sukomulyo merawat kebun apotek hidup di belakang perpustakaan. Di kebun itu tumbuh berbagai tanaman obat seperti jahe, kunyit, serai, dan lidah buaya. Ibu Sari, guru pembina lingkungan, menjelaskan bahwa tanaman obat tidak hanya bermanfaat bagi kesehatan, tetapi juga membuat halaman sekolah menjadi sejuk dan asri.\n\nKelompok piket dibagi menjadi dua regu. Regu Matahari bertugas menyiram tanaman dan mencabut rumput liar, sedangkan Regu Pelangi bertugas membuat pupuk kompos dari daun kering. Pada bulan keempat, tanaman jahe dan kunyit sudah bisa dipanen untuk diolah menjadi minuman sehat bersama di kelas. Semua siswa merasa bangga karena usaha kecil mereka membawa manfaat besar.',
        by: guru1UserId,
      },
      {
        key: 'BIN_STIM_2',
        subj: binSubjId,
        title: 'Kisah Rusa yang Jujur dan Kura-Kura',
        type: 'text',
        content:
          'Di tepi hutan jati yang rimbun, seekor rusa muda bernama Rino menemukan sekantong biji jagung emas di dekat jembatan kayu. Perut Rino sebenarnya sangat lapar karena sejak pagi ia belum makan. Namun, ia teringat pesan induknya bahwa barang yang bukan miliknya tidak boleh diambil sembarangan.\n\nTak lama kemudian, datanglah Pak Kura-Kura berjalan perlahan sambil wajahnya tampak cemas. "Apakah kamu melihat kantong kulit berisi benih jagungku, Rino? Itu bekal untuk musim tanam esok," tanya Pak Kura-Kura dengan napas terengah-engah. Tanpa ragu, Rino segera menyerahkan kantong itu. Pak Kura-Kura sangat berterima kasih dan berjanji akan mengundang Rino menikmati hasil panen pertama nanti.',
        by: guru1UserId,
      },
      {
        key: 'BIN_STIM_3',
        subj: binSubjId,
        title: 'Mengapa Langit Terlihat Biru?',
        type: 'text',
        content:
          'Pernahkah kamu bertanya-tanya mengapa langit pada siang hari yang cerah tampak berwarna biru? Cahaya matahari yang terlihat putih sebenarnya tersusun atas berbagai warna pelangi, mulai dari merah hingga ungu. Setiap warna memiliki panjang gelombang yang berbeda.\n\nSaat cahaya matahari memasuki atmosfer Bumi, cahaya tersebut bertabrakan dengan molekul gas dan partikel udara. Warna biru memiliki gelombang yang lebih pendek sehingga paling mudah dihamburkan ke segala arah oleh udara di atmosfer. Akibatnya, ketika kita menengadah ke langit pada siang hari, mata kita menangkap hamburan cahaya biru tersebut.',
        by: guru1UserId,
      },
      {
        key: 'BIN_STIM_4',
        subj: binSubjId,
        title: 'Data Peminjaman Buku Perpustakaan Cahaya (Januari–April)',
        type: 'mixed',
        content:
          'Perpustakaan SD Cahaya mencatat jumlah peminjaman buku oleh siswa kelas 6 selama empat bulan pertama tahun ajaran baru untuk mengetahui minat baca siswa.',
        tableJson: JSON.stringify({
          headers: ['Bulan', 'Buku Cerita', 'Buku Sains Anak', 'Buku Sejarah', 'Total'],
          rows: [
            ['Januari', '42', '28', '15', '85'],
            ['Februari', '38', '35', '17', '90'],
            ['Maret', '45', '40', '20', '105'],
            ['April', '50', '44', '26', '120'],
          ],
        }),
        by: guru1UserId,
      },
      {
        key: 'BIN_STIM_5',
        subj: binSubjId,
        title: 'Membatik Tulis, Warisan Budaya Nusantara',
        type: 'text',
        content:
          'Membatik merupakan seni melukis di atas kain menggunakan lilin panas yang disebut malam. Pengrajin memakai alat khusus bernama canting untuk menorehkan malam mengikuti pola yang telah digambar pada kain mori. Pekerjaan ini menuntut ketelitian dan kesabaran tinggi karena satu kesalahan tetesan malam dapat memengaruhi keindahan motif.\n\nDahulu, batik hanya dikenakan di lingkungan keraton. Kini, batik telah diakui dunia sebagai warisan budaya takbenda milik Indonesia. Banyak generasi muda mulai belajar membatik sekaligus memadukan motif tradisional seperti parang dan mega mendung dengan warna-warna cerah masa kini.',
        by: guru1UserId,
      },
      {
        key: 'MAT_STIM_1',
        subj: matSubjId,
        title: 'Tabel Hasil Panen Sayur Kebun Sekolah',
        type: 'table',
        content: 'Siswa kelas 6 mencatat hasil panen kebun hidroponik sekolah selama satu pekan dalam tabel berikut.',
        tableJson: JSON.stringify({
          headers: ['Jenis Sayur', 'Berat Panen (kg)', 'Harga per kg (Rp)'],
          rows: [
            ['Bayam Hijau', '12', '8.000'],
            ['Kangkung', '15', '6.000'],
            ['Selada', '8', '12.500'],
            ['Sawi', '10', '7.500'],
          ],
        }),
        by: guru2UserId,
      },
      {
        key: 'MAT_STIM_2',
        subj: matSubjId,
        title: 'Diagram Data Ekstrakurikuler Kelas 6',
        type: 'table',
        content: 'Berikut data jumlah siswa kelas 6 yang mengikuti kegiatan ekstrakurikuler pada semester ganjil (setiap siswa memilih tepat satu kegiatan).',
        tableJson: JSON.stringify({
          headers: ['Ekstrakurikuler', 'Jumlah Siswa'],
          rows: [
            ['Pramuka', '18'],
            ['Futsal', '12'],
            ['Seni Tari', '9'],
            ['Sains Club', '15'],
            ['Paduan Suara', '6'],
          ],
        }),
        by: guru2UserId,
      },
    ];

    for (const st of stimuliSeed) {
      const id = Number(
        insertStimulus.run(st.subj, st.title, st.type, st.content, st.tableJson ?? null, st.by).lastInsertRowid
      );
      stimuliIds.set(st.key, id);
    }

    // 6. 20 Bahasa Indonesia + 20 Matematika Original Questions
    const questionsSeed: SeedQuestionSpec[] = [
      // === BAHASA INDONESIA (20 soal) ===
      {
        code: 'BIN-001',
        subjectCode: 'BIN',
        materialCode: 'BIN-INF',
        submaterial: 'Informasi Tersurat',
        competency: 'Menemukan informasi tersurat dalam teks',
        type: 'pg',
        difficulty: 'mudah',
        cognitive: 'L1_pemahaman',
        stimulusKey: 'BIN_STIM_1',
        questionText: 'Berdasarkan teks "Kebun Apotek Hidup Sekolah Kami", apa tugas utama Regu Pelangi?',
        explanation: 'Pada paragraf kedua tertulis secara langsung bahwa "Regu Pelangi bertugas membuat pupuk kompos dari daun kering."',
        options: [
          { key: 'A', text: 'Menyiram tanaman obat setiap pagi', isCorrect: false },
          { key: 'B', text: 'Membuat pupuk kompos dari daun kering', isCorrect: true },
          { key: 'C', text: 'Mencabut rumput liar di halaman', isCorrect: false },
          { key: 'D', text: 'Memanen jahe dan kunyit setiap pekan', isCorrect: false },
        ],
      },
      {
        code: 'BIN-002',
        subjectCode: 'BIN',
        materialCode: 'BIN-IDE',
        submaterial: 'Ide Pokok Paragraf',
        competency: 'Menentukan ide pokok paragraf',
        type: 'pg',
        difficulty: 'sedang',
        cognitive: 'L2_penerapan',
        stimulusKey: 'BIN_STIM_1',
        questionText: 'Ide pokok paragraf pertama pada teks "Kebun Apotek Hidup Sekolah Kami" adalah ....',
        explanation: 'Paragraf pertama membahas kegiatan siswa kelas 6 merawat kebun apotek hidup beserta jenis tanaman dan manfaatnya bagi sekolah.',
        options: [
          { key: 'A', text: 'Kegiatan siswa kelas 6 merawat kebun apotek hidup sekolah', isCorrect: true },
          { key: 'B', text: 'Cara mengolah minuman sehat dari jahe dan kunyit', isCorrect: false },
          { key: 'C', text: 'Pembagian regu piket untuk membersihkan perpustakaan', isCorrect: false },
          { key: 'D', text: 'Langkah-langkah membuat pupuk kompos dari daun kering', isCorrect: false },
        ],
      },
      {
        code: 'BIN-003',
        subjectCode: 'BIN',
        materialCode: 'BIN-KATA',
        submaterial: 'Makna Kata Kontekstual',
        competency: 'Menentukan makna kata dalam konteks kalimat',
        type: 'pg',
        difficulty: 'mudah',
        cognitive: 'L1_pemahaman',
        stimulusKey: 'BIN_STIM_1',
        questionText: 'Makna kata "asri" pada kalimat "membuat halaman sekolah menjadi sejuk dan asri" adalah ....',
        explanation: 'Dalam konteks lingkungan kebun sekolah yang sejuk, kata "asri" bermakna indah, sedap dipandang, dan nyaman.',
        options: [
          { key: 'A', text: 'Sempit dan ramai', isCorrect: false },
          { key: 'B', text: 'Indah dan sedap dipandang', isCorrect: true },
          { key: 'C', text: 'Kering dan gersang', isCorrect: false },
          { key: 'D', text: 'Mahal dan mewah', isCorrect: false },
        ],
      },
      {
        code: 'BIN-004',
        subjectCode: 'BIN',
        materialCode: 'BIN-INF',
        submaterial: 'Kesesuaian Informasi',
        competency: 'Menilai kesesuaian pernyataan berdasarkan bacaan',
        type: 'pgk_multi',
        difficulty: 'sedang',
        cognitive: 'L2_penerapan',
        stimulusKey: 'BIN_STIM_1',
        questionText: 'Manakah pernyataan yang sesuai dengan isi teks "Kebun Apotek Hidup Sekolah Kami"? (Pilih lebih dari satu jawaban benar)',
        explanation: 'Berdasarkan bacaan: (A) benar, apotek hidup berada di belakang perpustakaan; (C) benar, jahe dan kunyit dipanen pada bulan keempat. Pilihan B salah karena ada dua regu piket, dan D salah karena kompos dibuat oleh Regu Pelangi.',
        options: [
          { key: 'A', text: 'Kebun apotek hidup terletak di belakang perpustakaan sekolah.', isCorrect: true },
          { key: 'B', text: 'Siswa dibagi menjadi tiga regu piket setiap hari Senin.', isCorrect: false },
          { key: 'C', text: 'Tanaman jahe dan kunyit dipanen pada bulan keempat.', isCorrect: true },
          { key: 'D', text: 'Regu Matahari bertugas membuat pupuk kompos.', isCorrect: false },
        ],
      },
      {
        code: 'BIN-005',
        subjectCode: 'BIN',
        materialCode: 'BIN-SAS',
        submaterial: 'Watak Tokoh',
        competency: 'Memahami karakter tokoh dalam teks sastra',
        type: 'pg',
        difficulty: 'mudah',
        cognitive: 'L1_pemahaman',
        stimulusKey: 'BIN_STIM_2',
        questionText: 'Berdasarkan cerita "Kisah Rusa yang Jujur dan Kura-Kura", sifat utama Rino adalah ....',
        explanation: 'Meskipun sangat lapar, Rino tidak mengambil jagung temuan tersebut dan langsung mengembalikannya kepada Pak Kura-Kura. Ini menunjukkan sifat jujur dan patuh nasihat.',
        options: [
          { key: 'A', text: 'Pemarah dan tergesa-gesa', isCorrect: false },
          { key: 'B', text: 'Jujur dan patuh pada nasihat orang tua', isCorrect: true },
          { key: 'C', text: 'Penakut dan pemalu', isCorrect: false },
          { key: 'D', text: 'Sombong dan suka pamer', isCorrect: false },
        ],
      },
      {
        code: 'BIN-006',
        subjectCode: 'BIN',
        materialCode: 'BIN-SAS',
        submaterial: 'Amanat Cerita',
        competency: 'Menentukan pesan atau amanat bacaan',
        type: 'pg',
        difficulty: 'sedang',
        cognitive: 'L2_penerapan',
        stimulusKey: 'BIN_STIM_2',
        questionText: 'Amanat yang dapat dipetik dari cerita Rino dan Pak Kura-Kura adalah ....',
        explanation: 'Pesan moral cerita adalah menjaga kejujuran dengan tidak mengambil barang milik orang lain meskipun kita sedang membutuhkannya.',
        options: [
          { key: 'A', text: 'Jangan berjalan sendirian di tepi hutan jati', isCorrect: false },
          { key: 'B', text: 'Kita harus selalu bersikap jujur dan mengembalikan barang temuan kepada pemiliknya', isCorrect: true },
          { key: 'C', text: 'Jagung emas hanya boleh ditanam oleh kura-kura', isCorrect: false },
          { key: 'D', text: 'Kita harus membawa bekal makanan sebelum bermain', isCorrect: false },
        ],
      },
      {
        code: 'BIN-007',
        subjectCode: 'BIN',
        materialCode: 'BIN-SAS',
        submaterial: 'Evaluasi Peristiwa Cerita',
        competency: 'Menilai kebenaran pernyataan dari teks sastra',
        type: 'pgk_kategori',
        difficulty: 'sedang',
        cognitive: 'L2_penerapan',
        stimulusKey: 'BIN_STIM_2',
        questionText: 'Tentukan apakah setiap pernyataan berikut Benar atau Salah berdasarkan kisah Rino dan Pak Kura-Kura!',
        explanation: 'Rino menemukan jagung di dekat jembatan kayu (Benar). Rino sempat memakan sebagian jagung (Salah, ia tidak memakannya). Pak Kura-Kura berjanji mengundang Rino saat panen pertama (Benar).',
        options: [
          { key: 'A', text: 'Rino menemukan kantong biji jagung emas di dekat jembatan kayu.', isCorrect: true, correctCategory: 'Benar', categoryLabel: 'Benar|Salah' },
          { key: 'B', text: 'Karena sangat lapar, Rino memakan separuh biji jagung sebelum bertemu Pak Kura-Kura.', isCorrect: false, correctCategory: 'Salah', categoryLabel: 'Benar|Salah' },
          { key: 'C', text: 'Pak Kura-Kura berjanji mengundang Rino saat panen pertama tiba.', isCorrect: true, correctCategory: 'Benar', categoryLabel: 'Benar|Salah' },
        ],
      },
      {
        code: 'BIN-008',
        subjectCode: 'BIN',
        materialCode: 'BIN-INF',
        submaterial: 'Hubungan Sebab Akibat',
        competency: 'Memahami hubungan antarparagraf dan sebab akibat',
        type: 'pg',
        difficulty: 'sedang',
        cognitive: 'L2_penerapan',
        stimulusKey: 'BIN_STIM_3',
        questionText: 'Mengapa cahaya biru paling banyak terlihat di langit pada siang hari?',
        explanation: 'Paragraf kedua menjelaskan bahwa warna biru memiliki panjang gelombang lebih pendek sehingga paling mudah dihamburkan ke segala arah oleh molekul udara.',
        options: [
          { key: 'A', text: 'Karena matahari hanya memancarkan cahaya warna biru pada siang hari', isCorrect: false },
          { key: 'B', text: 'Karena gelombang cahaya biru lebih pendek sehingga paling mudah dihamburkan atmosfer', isCorrect: true },
          { key: 'C', text: 'Karena lautan di Bumi memantulkan warna biru ke awan', isCorrect: false },
          { key: 'D', text: 'Karena mata manusia hanya mampu melihat warna biru saat siang', isCorrect: false },
        ],
      },
      {
        code: 'BIN-009',
        subjectCode: 'BIN',
        materialCode: 'BIN-IDE',
        submaterial: 'Tujuan Penulis',
        competency: 'Menentukan tujuan penulis dalam teks informasi',
        type: 'pg',
        difficulty: 'sedang',
        cognitive: 'L3_penalaran',
        stimulusKey: 'BIN_STIM_3',
        questionText: 'Tujuan utama penulis menulis teks "Mengapa Langit Terlihat Biru?" adalah ....',
        explanation: 'Teks tersebut merupakan artikel sains populer anak yang menjelaskan proses ilmiah terjadinya warna biru pada langit.',
        options: [
          { key: 'A', text: 'Mengajak pembaca agar sering melihat pelangi setelah hujan', isCorrect: false },
          { key: 'B', text: 'Menjelaskan penyebab ilmiah langit tampak berwarna biru pada siang hari', isCorrect: true },
          { key: 'C', text: 'Menceritakan pengalaman penulis mengamati atmosfer dari pesawat', isCorrect: false },
          { key: 'D', text: 'Membandingkan warna langit di desa dan di kota besar', isCorrect: false },
        ],
      },
      {
        code: 'BIN-010',
        subjectCode: 'BIN',
        materialCode: 'BIN-IDE',
        submaterial: 'Simpulan Teks',
        competency: 'Menyimpulkan isi bacaan secara tepat',
        type: 'pg',
        difficulty: 'sulit',
        cognitive: 'L3_penalaran',
        stimulusKey: 'BIN_STIM_3',
        questionText: 'Simpulan yang paling tepat dari keseluruhan teks "Mengapa Langit Terlihat Biru?" adalah ....',
        explanation: 'Simpulan merangkum gagasan dari paragraf 1 dan 2: cahaya putih matahari memiliki berbagai warna, dan gelombang biru yang pendek paling mudah dihamburkan atmosfer sehingga langit terlihat biru.',
        options: [
          { key: 'A', text: 'Cahaya matahari berwarna putih dan tidak memiliki warna pelangi.', isCorrect: false },
          { key: 'B', text: 'Langit berwarna biru karena partikel udara lebih mudah menghamburkan cahaya biru yang bergelombang pendek.', isCorrect: true },
          { key: 'C', text: 'Warna merah dan ungu tidak dapat masuk ke atmosfer Bumi.', isCorrect: false },
          { key: 'D', text: 'Atmosfer Bumi hanya berfungsi mengubah warna matahari pada malam hari.', isCorrect: false },
        ],
      },
      {
        code: 'BIN-011',
        subjectCode: 'BIN',
        materialCode: 'BIN-TAB',
        submaterial: 'Membaca Data Tabel',
        competency: 'Memahami dan membandingkan informasi pada tabel',
        type: 'pg',
        difficulty: 'mudah',
        cognitive: 'L1_pemahaman',
        stimulusKey: 'BIN_STIM_4',
        questionText: 'Pada bulan apakah peminjaman Buku Sains Anak mengalami peningkatan paling tinggi dibanding bulan sebelumnya?',
        explanation: 'Perubahan peminjaman Buku Sains Anak: Jan->Feb naik 7 (28 ke 35), Feb->Mar naik 5 (35 ke 40), Mar->Apr naik 4 (40 ke 44). Kenaikan tertinggi terjadi pada bulan Februari.',
        options: [
          { key: 'A', text: 'Januari', isCorrect: false },
          { key: 'B', text: 'Februari', isCorrect: true },
          { key: 'C', text: 'Maret', isCorrect: false },
          { key: 'D', text: 'April', isCorrect: false },
        ],
      },
      {
        code: 'BIN-012',
        subjectCode: 'BIN',
        materialCode: 'BIN-TAB',
        submaterial: 'Menafsirkan Tabel',
        competency: 'Menafsirkan informasi dari tabel',
        type: 'pgk_multi',
        difficulty: 'sedang',
        cognitive: 'L2_penerapan',
        stimulusKey: 'BIN_STIM_4',
        questionText: 'Pilih semua pernyataan yang tepat berdasarkan Tabel Peminjaman Buku Perpustakaan Cahaya!',
        explanation: 'Buku Cerita selalu menjadi jenis buku paling banyak dipinjam setiap bulan (42, 38, 45, 50 -> Benar). Total peminjaman terus meningkat dari 85 menjadi 120 (Benar). Buku Sejarah paling sedikit setiap bulan (bukan terbanyak). Pada Februari buku cerita turun dari 42 menjadi 38 (tidak selalu naik).',
        options: [
          { key: 'A', text: 'Buku Cerita selalu menjadi jenis buku yang paling banyak dipinjam setiap bulannya.', isCorrect: true },
          { key: 'B', text: 'Total peminjaman buku selalu meningkat dari Januari hingga April.', isCorrect: true },
          { key: 'C', text: 'Peminjaman Buku Cerita selalu naik setiap bulan tanpa pernah turun.', isCorrect: false },
          { key: 'D', text: 'Buku Sejarah lebih diminati daripada Buku Sains Anak pada bulan Maret.', isCorrect: false },
        ],
      },
      {
        code: 'BIN-013',
        subjectCode: 'BIN',
        materialCode: 'BIN-TAB',
        submaterial: 'Validasi Pernyataan Tabel',
        competency: 'Menilai kesesuaian informasi tabel',
        type: 'pgk_kategori',
        difficulty: 'sedang',
        cognitive: 'L3_penalaran',
        stimulusKey: 'BIN_STIM_4',
        questionText: 'Tentukan kategori Sesuai atau Tidak Sesuai untuk setiap pernyataan berikut berdasarkan tabel Perpustakaan Cahaya!',
        explanation: '1) Total Maret (105) lebih besar dari Januari (85) -> Sesuai. 2) Selisih Buku Cerita dan Sejarah pada April = 50 - 26 = 24 -> Sesuai. 3) Jumlah peminjaman seluruh buku selama 4 bulan = 85+90+105+120 = 400 (bukan 380) -> Tidak Sesuai.',
        options: [
          { key: 'A', text: 'Total peminjaman bulan Maret lebih banyak 20 buku dibanding bulan Januari.', isCorrect: true, correctCategory: 'Sesuai', categoryLabel: 'Sesuai|Tidak Sesuai' },
          { key: 'B', text: 'Selisih peminjaman Buku Cerita dan Buku Sejarah pada bulan April adalah 24 buku.', isCorrect: true, correctCategory: 'Sesuai', categoryLabel: 'Sesuai|Tidak Sesuai' },
          { key: 'C', text: 'Total seluruh peminjaman selama Januari sampai April berjumlah 380 buku.', isCorrect: false, correctCategory: 'Tidak Sesuai', categoryLabel: 'Sesuai|Tidak Sesuai' },
        ],
      },
      {
        code: 'BIN-014',
        subjectCode: 'BIN',
        materialCode: 'BIN-KATA',
        submaterial: 'Istilah Budaya',
        competency: 'Menentukan makna kata/istilah dalam teks budaya',
        type: 'pg',
        difficulty: 'mudah',
        cognitive: 'L1_pemahaman',
        stimulusKey: 'BIN_STIM_5',
        questionText: 'Dalam teks "Membatik Tulis, Warisan Budaya Nusantara", apa yang dimaksud dengan "canting"?',
        explanation: 'Kalimat kedua paragraf pertama menyebutkan: "Pengrajin memakai alat khusus bernama canting untuk menorehkan malam mengikuti pola..."',
        options: [
          { key: 'A', text: 'Lilin panas yang dicairkan untuk mewarnai kain', isCorrect: false },
          { key: 'B', text: 'Alat khusus untuk menorehkan malam mengikuti pola batik', isCorrect: true },
          { key: 'C', text: 'Kain putih polos berbahan katun halus', isCorrect: false },
          { key: 'D', text: 'Motif tradisional khas lingkungan keraton', isCorrect: false },
        ],
      },
      {
        code: 'BIN-015',
        subjectCode: 'BIN',
        materialCode: 'BIN-IDE',
        submaterial: 'Hubungan Antarparagraf',
        competency: 'Memahami hubungan antarparagraf',
        type: 'pg',
        difficulty: 'sulit',
        cognitive: 'L3_penalaran',
        stimulusKey: 'BIN_STIM_5',
        questionText: 'Bagaimana hubungan antara paragraf pertama dan paragraf kedua pada teks tentang membatik?',
        explanation: 'Paragraf pertama menjelaskan teknik/proses membatik, sedangkan paragraf kedua menjelaskan perkembangan kedudukan dan pelestarian batik dari masa lalu hingga kini.',
        options: [
          { key: 'A', text: 'Paragraf kedua memaparkan perkembangan dan pengakuan batik setelah paragraf pertama menjelaskan proses pembuatannya.', isCorrect: true },
          { key: 'B', text: 'Paragraf kedua membantah pernyataan tentang canting pada paragraf pertama.', isCorrect: false },
          { key: 'C', text: 'Paragraf kedua menjelaskan harga jual batik di luar negeri.', isCorrect: false },
          { key: 'D', text: 'Paragraf pertama dan kedua sama-sama membahas cara mencuci kain mori.', isCorrect: false },
        ],
      },
      {
        code: 'BIN-016',
        subjectCode: 'BIN',
        materialCode: 'BIN-KATA',
        submaterial: 'Ungkapan',
        competency: 'Memahami makna ungkapan dalam konteks kalimat',
        type: 'pg',
        difficulty: 'sedang',
        cognitive: 'L2_penerapan',
        questionText: 'Bacalah kalimat berikut: "Meskipun menjadi juara lomba membaca puisi tingkat kabupaten, Dinda tetap rendah hati dan mau membantu teman-temannya berlatih." Makna ungkapan "rendah hati" adalah ....',
        explanation: 'Ungkapan "rendah hati" berarti tidak sombong atau bersikap sederhana meskipun memiliki kelebihan atau prestasi.',
        options: [
          { key: 'A', text: 'Merasa kurang percaya diri', isCorrect: false },
          { key: 'B', text: 'Tidak sombong', isCorrect: true },
          { key: 'C', text: 'Mudah putus asa', isCorrect: false },
          { key: 'D', text: 'Suka menyendiri', isCorrect: false },
        ],
      },
      {
        code: 'BIN-017',
        subjectCode: 'BIN',
        materialCode: 'BIN-INF',
        submaterial: 'Informasi Penting',
        competency: 'Menentukan informasi penting dari teks pendek',
        type: 'pg',
        difficulty: 'mudah',
        cognitive: 'L1_pemahaman',
        questionText: 'Bacalah kutipan teks berikut: "Sampah plastik membutuhkan ratusan tahun untuk terurai di dalam tanah. Oleh karena itu, membawa tas kain saat berbelanja dan memakai botol minum isi ulang merupakan langkah sederhana untuk mengurangi timbunan sampah plastik." Informasi penting dari kutipan tersebut adalah ....',
        explanation: 'Gagasan utama kutipan tersebut adalah upaya sederhana mengurangi sampah plastik (membawa tas kain dan botol isi ulang) karena plastik sangat lama terurai.',
        options: [
          { key: 'A', text: 'Plastik lebih ringan daripada tas kain saat berbelanja.', isCorrect: false },
          { key: 'B', text: 'Penggunaan tas kain dan botol isi ulang membantu mengurangi sampah plastik yang sulit terurai.', isCorrect: true },
          { key: 'C', text: 'Semua toko dilarang menjual minuman kemasan botol.', isCorrect: false },
          { key: 'D', text: 'Tanah menjadi subur apabila dicampur dengan sampah plastik.', isCorrect: false },
        ],
      },
      {
        code: 'BIN-018',
        subjectCode: 'BIN',
        materialCode: 'BIN-KATA',
        submaterial: 'Peribahasa & Ungkapan',
        competency: 'Menentukan makna ungkapan dalam teks',
        type: 'pg',
        difficulty: 'sedang',
        cognitive: 'L2_penerapan',
        questionText: 'Pak RT meminta warga menjaga kebersihan selokan sebelum musim hujan tiba agar tidak banjir. Peribahasa yang paling tepat menggambarkan tindakan tersebut adalah ....',
        explanation: '"Sedia payung sebelum hujan" berarti mempersiapkan diri atau melakukan pencegahan sebelum masalah/bencana datang.',
        options: [
          { key: 'A', text: 'Bagai air di daun talas', isCorrect: false },
          { key: 'B', text: 'Sedia payung sebelum hujan', isCorrect: true },
          { key: 'C', text: 'Berat sama dipikul, ringan sama dijinjing', isCorrect: false },
          { key: 'D', text: 'Tong kosong nyaring bunyinya', isCorrect: false },
        ],
      },
      {
        code: 'BIN-019',
        subjectCode: 'BIN',
        materialCode: 'BIN-IDE',
        submaterial: 'Menilai Kualitas Informasi',
        competency: 'Menilai pernyataan yang sesuai dengan prinsip literasi',
        type: 'pgk_multi',
        difficulty: 'sulit',
        cognitive: 'L3_penalaran',
        stimulusKey: 'BIN_STIM_5',
        questionText: 'Berdasarkan teks "Membatik Tulis, Warisan Budaya Nusantara", manakah pernyataan yang menunjukkan alasan batik perlu dilestarikan? (Pilih dua jawaban yang benar)',
        explanation: 'Dari teks dijelaskan bahwa batik diakui dunia sebagai warisan budaya takbenda milik Indonesia (A) dan memiliki nilai seni serta ketelitian tinggi dengan motif tradisional khas (C).',
        options: [
          { key: 'A', text: 'Batik diakui dunia sebagai warisan budaya takbenda milik Indonesia.', isCorrect: true },
          { key: 'B', text: 'Batik hanya boleh dipakai oleh kalangan keraton saja.', isCorrect: false },
          { key: 'C', text: 'Batik merupakan karya seni bernilai tinggi dengan motif tradisional yang khas.', isCorrect: true },
          { key: 'D', text: 'Canting terbuat dari kain mori yang sangat langka.', isCorrect: false },
        ],
      },
      {
        code: 'BIN-020',
        subjectCode: 'BIN',
        materialCode: 'BIN-SAS',
        submaterial: 'Teks Puisi Anak',
        competency: 'Menafsirkan makna puisi anak',
        type: 'pg',
        difficulty: 'sedang',
        cognitive: 'L2_penerapan',
        questionText: 'Bacalah bait puisi berikut:\n"Mentari pagi menyapa hangat,\nMembuka lembaran buku di meja belajar,\nSetetes ilmu hari ini,\nMenjadi lentera langkahku esok hari."\nMakna kata "lentera" pada bait puisi tersebut adalah ....',
        explanation: 'Dalam puisi tersebut, ilmu diibaratkan "lentera" (lampu/penerang), yang bermakna petunjuk atau penerang jalan menuju masa depan yang baik.',
        options: [
          { key: 'A', text: 'Hiasan meja belajar di malam hari', isCorrect: false },
          { key: 'B', text: 'Penunjuk jalan atau penerang menuju masa depan', isCorrect: true },
          { key: 'C', text: 'Hadiah perlombaan di sekolah', isCorrect: false },
          { key: 'D', text: 'Alat tulis untuk menggambar peta', isCorrect: false },
        ],
      },

      // === MATEMATIKA (20 soal) ===
      {
        code: 'MAT-001',
        subjectCode: 'MAT',
        materialCode: 'MAT-BIL',
        submaterial: 'Operasi Hitung Campuran',
        competency: 'Menyelesaikan operasi hitung campuran bilangan cacah',
        type: 'pg',
        difficulty: 'mudah',
        cognitive: 'L1_pemahaman',
        questionText: 'Hasil dari 1.250 + 24 × 15 − 310 adalah ....',
        explanation: 'Langkah 1: Kerjakan perkalian lebih dahulu -> 24 × 15 = 360.\nLangkah 2: Hitung penjumlahan dan pengurangan dari kiri -> 1.250 + 360 = 1.610.\nLangkah 3: 1.610 − 310 = 1.300.',
        options: [
          { key: 'A', text: '1.200', isCorrect: false },
          { key: 'B', text: '1.300', isCorrect: true },
          { key: 'C', text: '1.560', isCorrect: false },
          { key: 'D', text: '18.750', isCorrect: false },
        ],
      },
      {
        code: 'MAT-002',
        subjectCode: 'MAT',
        materialCode: 'MAT-BIL',
        submaterial: 'Masalah Sehari-hari Bilangan Cacah',
        competency: 'Menerapkan operasi bilangan cacah pada transaksi',
        type: 'pg',
        difficulty: 'sedang',
        cognitive: 'L2_penerapan',
        stimulusKey: 'MAT_STIM_1',
        questionText: 'Perhatikan Tabel Hasil Panen Sayur Kebun Sekolah! Jika seluruh hasil panen Bayam Hijau dan Selada terjual habis, berapa total uang yang diperoleh sekolah?',
        explanation: 'Langkah 1: Pendapatan Bayam Hijau = 12 kg × Rp8.000 = Rp96.000.\nLangkah 2: Pendapatan Selada = 8 kg × Rp12.500 = Rp100.000.\nLangkah 3: Total = Rp96.000 + Rp100.000 = Rp196.000.',
        options: [
          { key: 'A', text: 'Rp186.000', isCorrect: false },
          { key: 'B', text: 'Rp196.000', isCorrect: true },
          { key: 'C', text: 'Rp206.000', isCorrect: false },
          { key: 'D', text: 'Rp210.000', isCorrect: false },
        ],
      },
      {
        code: 'MAT-003',
        subjectCode: 'MAT',
        materialCode: 'MAT-BIL',
        submaterial: 'Pembagian Bersisa dalam Konteks',
        competency: 'Menyelesaikan masalah pembagian bilangan cacah',
        type: 'pg',
        difficulty: 'sedang',
        cognitive: 'L2_penerapan',
        questionText: 'Koperasi sekolah memiliki 248 buku tulis yang akan dikemas ke dalam paket berisi masing-masing 12 buku untuk disumbangkan. Berapa paket penuh yang dapat dibuat dan berapa sisa bukunya?',
        explanation: 'Langkah 1: Bagi 248 dengan 12 -> 12 × 20 = 240.\nLangkah 2: Sisa buku = 248 − 240 = 8 buku.\nJadi terbentuk 20 paket penuh dengan sisa 8 buku.',
        options: [
          { key: 'A', text: '20 paket dan sisa 4 buku', isCorrect: false },
          { key: 'B', text: '20 paket dan sisa 8 buku', isCorrect: true },
          { key: 'C', text: '21 paket dan sisa 4 buku', isCorrect: false },
          { key: 'D', text: '19 paket dan sisa 10 buku', isCorrect: false },
        ],
      },
      {
        code: 'MAT-004',
        subjectCode: 'MAT',
        materialCode: 'MAT-PEC',
        submaterial: 'Pecahan Senilai',
        competency: 'Menentukan pecahan senilai',
        type: 'pg',
        difficulty: 'mudah',
        cognitive: 'L1_pemahaman',
        questionText: 'Pecahan yang senilai dengan 3/4 adalah ....',
        explanation: 'Kalikan pembilang dan penyebut 3/4 dengan bilangan yang sama (misalnya 6): (3 × 6) / (4 × 6) = 18/24.',
        options: [
          { key: 'A', text: '9/16', isCorrect: false },
          { key: 'B', text: '15/24', isCorrect: false },
          { key: 'C', text: '18/24', isCorrect: true },
          { key: 'D', text: '12/20', isCorrect: false },
        ],
      },
      {
        code: 'MAT-005',
        subjectCode: 'MAT',
        materialCode: 'MAT-PEC',
        submaterial: 'Pengurutan Pecahan, Desimal & Persen',
        competency: 'Mengurutkan berbagai bentuk bilangan pecahan',
        type: 'pg',
        difficulty: 'sedang',
        cognitive: 'L2_penerapan',
        questionText: 'Urutan bilangan berikut dari yang terkecil ke terbesar adalah: 0,65 ; 3/5 ; 72% ; 5/8',
        explanation: 'Langkah 1: Ubah semua menjadi desimal:\n- 0,65 = 0,650\n- 3/5 = 0,600\n- 72% = 0,720\n- 5/8 = 0,625\nLangkah 2: Urutkan dari terkecil -> 0,600 (3/5) ; 0,625 (5/8) ; 0,650 (0,65) ; 0,720 (72%).',
        options: [
          { key: 'A', text: '3/5 ; 5/8 ; 0,65 ; 72%', isCorrect: true },
          { key: 'B', text: '5/8 ; 3/5 ; 0,65 ; 72%', isCorrect: false },
          { key: 'C', text: '0,65 ; 3/5 ; 5/8 ; 72%', isCorrect: false },
          { key: 'D', text: '3/5 ; 0,65 ; 5/8 ; 72%', isCorrect: false },
        ],
      },
      {
        code: 'MAT-006',
        subjectCode: 'MAT',
        materialCode: 'MAT-PEC',
        submaterial: 'Operasi Hitung Pecahan',
        competency: 'Menghitung penjumlahan dan pengurangan pecahan',
        type: 'pg',
        difficulty: 'sedang',
        cognitive: 'L2_penerapan',
        questionText: 'Ibu membeli 2 1/2 kg tepung terigu. Sebanyak 1 3/4 kg digunakan untuk membuat kue bolu, lalu ibu membeli lagi 1/2 kg. Berapa kg persediaan tepung ibu sekarang?',
        explanation: 'Langkah 1: Hitung sisa setelah dipakai = 2 1/2 − 1 3/4 = 5/2 − 7/4 = 10/4 − 7/4 = 3/4 kg.\nLangkah 2: Tambahkan tepung yang baru dibeli = 3/4 + 1/2 = 3/4 + 2/4 = 5/4 = 1 1/4 kg.',
        options: [
          { key: 'A', text: '1 1/4 kg', isCorrect: true },
          { key: 'B', text: '1 1/2 kg', isCorrect: false },
          { key: 'C', text: '3/4 kg', isCorrect: false },
          { key: 'D', text: '1 3/4 kg', isCorrect: false },
        ],
      },
      {
        code: 'MAT-007',
        subjectCode: 'MAT',
        materialCode: 'MAT-PEC',
        submaterial: 'Hubungan Pecahan & Persen',
        competency: 'Menyelesaikan soal diskon dan persentase',
        type: 'pgk_multi',
        difficulty: 'sulit',
        cognitive: 'L3_penalaran',
        questionText: 'Di toko buku, sebuah tas sekolah seharga Rp160.000 mendapat diskon 25%. Pilihlah semua pernyataan yang BENAR mengenai harga tas tersebut!',
        explanation: 'Besar diskon = 25% × Rp160.000 = 1/4 × 160.000 = Rp40.000 (A benar).\nHarga setelah diskon = Rp160.000 − Rp40.000 = Rp120.000 (C benar).\nJika membayar dengan uang Rp150.000, kembaliannya Rp30.000 (bukan Rp20.000).',
        options: [
          { key: 'A', text: 'Besar potongan harga (diskon) adalah Rp40.000.', isCorrect: true },
          { key: 'B', text: 'Harga tas setelah diskon adalah Rp135.000.', isCorrect: false },
          { key: 'C', text: 'Pembeli cukup membayar sebesar 3/4 dari harga awal, yaitu Rp120.000.', isCorrect: true },
          { key: 'D', text: 'Jika membayar dengan uang Rp150.000, kembaliannya adalah Rp20.000.', isCorrect: false },
        ],
      },
      {
        code: 'MAT-008',
        subjectCode: 'MAT',
        materialCode: 'MAT-FPB',
        submaterial: 'FPB dalam Kehidupan Sehari-hari',
        competency: 'Menyelesaikan masalah pembagian sama rata dengan FPB',
        type: 'pg',
        difficulty: 'sedang',
        cognitive: 'L2_penerapan',
        questionText: 'Panitia bakti sosial menyiapkan 48 bungkus mi instan dan 60 kotak susu untuk dibagikan ke beberapa keluarga dengan jumlah isi yang sama banyak. Berapa jumlah keluarga terbanyak yang dapat menerima bantuan tersebut?',
        explanation: 'Langkah 1: Cari FPB dari 48 dan 60.\n- Faktorisasi prima 48 = 2^4 × 3\n- Faktorisasi prima 60 = 2^2 × 3 × 5\nLangkah 2: FPB = 2^2 × 3 = 4 × 3 = 12.\nJadi paling banyak ada 12 keluarga yang menerima bantuan.',
        options: [
          { key: 'A', text: '6 keluarga', isCorrect: false },
          { key: 'B', text: '12 keluarga', isCorrect: true },
          { key: 'C', text: '15 keluarga', isCorrect: false },
          { key: 'D', text: '24 keluarga', isCorrect: false },
        ],
      },
      {
        code: 'MAT-009',
        subjectCode: 'MAT',
        materialCode: 'MAT-FPB',
        submaterial: 'KPK dalam Jadwal Bersama',
        competency: 'Menyelesaikan masalah jadwal berulang menggunakan KPK',
        type: 'pg',
        difficulty: 'sedang',
        cognitive: 'L2_penerapan',
        questionText: 'Lampu taman A menyala setiap 6 menit sekali, sedangkan lampu taman B menyala setiap 8 menit sekali. Jika kedua lampu menyala bersama pada pukul 18.15, pukul berapa kedua lampu menyala bersama lagi?',
        explanation: 'Langkah 1: Cari KPK dari 6 dan 8.\n- Kelipatan 6: 6, 12, 18, 24, ...\n- Kelipatan 8: 8, 16, 24, ...\nKPK(6, 8) = 24 menit.\nLangkah 2: Tambahkan 24 menit ke pukul 18.15 -> 18.15 + 00.24 = pukul 18.39.',
        options: [
          { key: 'A', text: '18.29', isCorrect: false },
          { key: 'B', text: '18.39', isCorrect: true },
          { key: 'C', text: '18.45', isCorrect: false },
          { key: 'D', text: '19.03', isCorrect: false },
        ],
      },
      {
        code: 'MAT-010',
        subjectCode: 'MAT',
        materialCode: 'MAT-FPB',
        submaterial: 'Analisis Faktor & Kelipatan',
        competency: 'Mengevaluasi pernyataan tentang faktor, KPK, dan FPB',
        type: 'pgk_kategori',
        difficulty: 'sulit',
        cognitive: 'L3_penalaran',
        questionText: 'Diketahui dua bilangan yaitu 18 dan 24. Tentukan apakah pernyataan berikut Benar atau Salah!',
        explanation: '1) FPB(18, 24) = 6 -> Benar.\n2) KPK(18, 24) = 72, bukan 48 -> Salah.\n3) Faktor persekutuan 18 dan 24 adalah 1, 2, 3, 6 (semuanya habis membagi 6) -> Benar.',
        options: [
          { key: 'A', text: 'FPB dari 18 dan 24 adalah 6.', isCorrect: true, correctCategory: 'Benar', categoryLabel: 'Benar|Salah' },
          { key: 'B', text: 'KPK dari 18 dan 24 adalah 48.', isCorrect: false, correctCategory: 'Salah', categoryLabel: 'Benar|Salah' },
          { key: 'C', text: 'Bilangan 3 merupakan salah satu faktor persekutuan dari 18 dan 24.', isCorrect: true, correctCategory: 'Benar', categoryLabel: 'Benar|Salah' },
        ],
      },
      {
        code: 'MAT-011',
        subjectCode: 'MAT',
        materialCode: 'MAT-GEO',
        submaterial: 'Keliling & Luas Bangun Datar',
        competency: 'Menghitung keliling dan luas persegi panjang',
        type: 'pg',
        difficulty: 'mudah',
        cognitive: 'L1_pemahaman',
        questionText: 'Sebuah lapangan berbentuk persegi panjang memiliki panjang 28 m dan lebar 16 m. Berapa keliling lapangan tersebut?',
        explanation: 'Rumus keliling persegi panjang = 2 × (panjang + lebar).\nK = 2 × (28 + 16) = 2 × 44 = 88 meter.',
        options: [
          { key: 'A', text: '44 m', isCorrect: false },
          { key: 'B', text: '88 m', isCorrect: true },
          { key: 'C', text: '224 m', isCorrect: false },
          { key: 'D', text: '448 m', isCorrect: false },
        ],
      },
      {
        code: 'MAT-012',
        subjectCode: 'MAT',
        materialCode: 'MAT-GEO',
        submaterial: 'Luas Segitiga',
        competency: 'Menghitung luas bangun datar gabungan sederhana',
        type: 'pg',
        difficulty: 'sedang',
        cognitive: 'L2_penerapan',
        questionText: 'Sebuah taman berbentuk persegi dengan panjang sisi 10 m. Di bagian tengahnya dibuat kolam ikan berbentuk segitiga dengan alas 6 m dan tinggi 4 m. Berapa luas bagian taman yang tidak tertutup kolam?',
        explanation: 'Langkah 1: Luas taman persegi = 10 × 10 = 100 m².\nLangkah 2: Luas kolam segitiga = 1/2 × alas × tinggi = 1/2 × 6 × 4 = 12 m².\nLangkah 3: Luas sisa taman = 100 − 12 = 88 m².',
        options: [
          { key: 'A', text: '76 m²', isCorrect: false },
          { key: 'B', text: '88 m²', isCorrect: true },
          { key: 'C', text: '90 m²', isCorrect: false },
          { key: 'D', text: '112 m²', isCorrect: false },
        ],
      },
      {
        code: 'MAT-013',
        subjectCode: 'MAT',
        materialCode: 'MAT-GEO',
        submaterial: 'Volume Balok & Kubus',
        competency: 'Menghitung volume bangun ruang sederhana',
        type: 'pg',
        difficulty: 'sedang',
        cognitive: 'L2_penerapan',
        questionText: 'Sebuah akuarium berbentuk balok memiliki panjang 50 cm, lebar 30 cm, dan tinggi 40 cm. Jika akuarium diisi air hingga penuh, berapa liter volume air di dalamnya? (1 liter = 1.000 cm³)',
        explanation: 'Langkah 1: Volume balok = p × l × t = 50 × 30 × 40 = 60.000 cm³.\nLangkah 2: Ubah ke liter = 60.000 / 1.000 = 60 liter.',
        options: [
          { key: 'A', text: '6 liter', isCorrect: false },
          { key: 'B', text: '60 liter', isCorrect: true },
          { key: 'C', text: '120 liter', isCorrect: false },
          { key: 'D', text: '600 liter', isCorrect: false },
        ],
      },
      {
        code: 'MAT-014',
        subjectCode: 'MAT',
        materialCode: 'MAT-GEO',
        submaterial: 'Sifat Bangun Ruang & Visualisasi',
        competency: 'Mengidentifikasi sifat bangun ruang kubus dan balok',
        type: 'pgk_multi',
        difficulty: 'sedang',
        cognitive: 'L2_penerapan',
        questionText: 'Pilihlah semua pernyataan yang BENAR mengenai sifat bangun ruang kubus!',
        explanation: 'Kubus memiliki 6 sisi berbentuk persegi yang sama luas (A benar), 12 rusuk sama panjang (B benar), dan 8 titik sudut (D benar). Pernyataan C salah karena sisi kubus berbentuk persegi, bukan segitiga.',
        options: [
          { key: 'A', text: 'Memiliki 6 sisi berbentuk persegi yang sama besar.', isCorrect: true },
          { key: 'B', text: 'Memiliki 12 rusuk yang sama panjang.', isCorrect: true },
          { key: 'C', text: 'Semua sisinya berbentuk segitiga sama sisi.', isCorrect: false },
          { key: 'D', text: 'Memiliki 8 titik sudut.', isCorrect: true },
        ],
      },
      {
        code: 'MAT-015',
        subjectCode: 'MAT',
        materialCode: 'MAT-GEO',
        submaterial: 'Satuan Waktu, Panjang & Berat',
        competency: 'Menyelesaikan masalah konversi satuan baku',
        type: 'pg',
        difficulty: 'sedang',
        cognitive: 'L2_penerapan',
        questionText: 'Ayah berangkat dari rumah pukul 06.45 mengendarai sepeda motor menuju kantor dengan kecepatan rata-rata 40 km/jam. Jika jarak rumah ke kantor 30 km, pukul berapa ayah tiba di kantor?',
        explanation: 'Langkah 1: Hitung waktu tempuh = Jarak / Kecepatan = 30 km / 40 km/jam = 3/4 jam.\nLangkah 2: Ubah ke menit -> 3/4 × 60 menit = 45 menit.\nLangkah 3: 06.45 + 45 menit = 07.30.',
        options: [
          { key: 'A', text: '07.15', isCorrect: false },
          { key: 'B', text: '07.30', isCorrect: true },
          { key: 'C', text: '07.45', isCorrect: false },
          { key: 'D', text: '08.00', isCorrect: false },
        ],
      },
      {
        code: 'MAT-016',
        subjectCode: 'MAT',
        materialCode: 'MAT-GEO',
        submaterial: 'Visualisasi Ruang (Tampak Atas/Depan)',
        competency: 'Menentukan visualisasi bangun dari susunan kubus satuan',
        type: 'pg',
        difficulty: 'sulit',
        cognitive: 'L3_penalaran',
        questionText: 'Rafi menyusun kubus satuan menjadi bangun berbentuk huruf L: baris bawah terdiri atas 4 kubus berjajar ke kanan, dan di atas kubus paling kiri ditumpuk 2 kubus lagi ke atas. Berapa jumlah seluruh kubus satuan yang digunakan Rafi?',
        explanation: 'Langkah 1: Baris dasar memiliki 4 kubus.\nLangkah 2: Di atas kubus paling kiri ditambah 2 kubus bertingkat.\nLangkah 3: Total kubus satuan = 4 + 2 = 6 kubus satuan.',
        options: [
          { key: 'A', text: '5 kubus satuan', isCorrect: false },
          { key: 'B', text: '6 kubus satuan', isCorrect: true },
          { key: 'C', text: '7 kubus satuan', isCorrect: false },
          { key: 'D', text: '8 kubus satuan', isCorrect: false },
        ],
      },
      {
        code: 'MAT-017',
        subjectCode: 'MAT',
        materialCode: 'MAT-DAT',
        submaterial: 'Membaca & Membandingkan Data',
        competency: 'Membaca dan membandingkan data pada tabel',
        type: 'pg',
        difficulty: 'mudah',
        cognitive: 'L1_pemahaman',
        stimulusKey: 'MAT_STIM_2',
        questionText: 'Berdasarkan Tabel Data Ekstrakurikuler Kelas 6, berapa jumlah seluruh siswa kelas 6 yang mengikuti ekstrakurikuler?',
        explanation: 'Jumlahkan seluruh data: 18 (Pramuka) + 12 (Futsal) + 9 (Seni Tari) + 15 (Sains Club) + 6 (Paduan Suara) = 60 siswa.',
        options: [
          { key: 'A', text: '50 siswa', isCorrect: false },
          { key: 'B', text: '54 siswa', isCorrect: false },
          { key: 'C', text: '60 siswa', isCorrect: true },
          { key: 'D', text: '64 siswa', isCorrect: false },
        ],
      },
      {
        code: 'MAT-018',
        subjectCode: 'MAT',
        materialCode: 'MAT-DAT',
        submaterial: 'Persentase Data',
        competency: 'Menghitung persentase bagian dari keseluruhan data',
        type: 'pg',
        difficulty: 'sedang',
        cognitive: 'L2_penerapan',
        stimulusKey: 'MAT_STIM_2',
        questionText: 'Berapa persen siswa yang mengikuti ekstrakurikuler Sains Club dari seluruh siswa kelas 6?',
        explanation: 'Langkah 1: Total siswa = 60.\nLangkah 2: Siswa Sains Club = 15.\nLangkah 3: Persentase = (15 / 60) × 100% = 1/4 × 100% = 25%.',
        options: [
          { key: 'A', text: '15%', isCorrect: false },
          { key: 'B', text: '20%', isCorrect: false },
          { key: 'C', text: '25%', isCorrect: true },
          { key: 'D', text: '30%', isCorrect: false },
        ],
      },
      {
        code: 'MAT-019',
        subjectCode: 'MAT',
        materialCode: 'MAT-DAT',
        submaterial: 'Interpretasi Data Tabel',
        competency: 'Menilai kebenaran pernyataan berdasarkan data',
        type: 'pgk_kategori',
        difficulty: 'sedang',
        cognitive: 'L3_penalaran',
        stimulusKey: 'MAT_STIM_2',
        questionText: 'Perhatikan Data Ekstrakurikuler Kelas 6! Tentukan apakah pernyataan berikut Benar atau Salah!',
        explanation: '1) Selisih Pramuka (18) dan Paduan Suara (6) = 12 siswa -> Benar.\n2) Futsal (12) = 2 × Paduan Suara (6) -> Benar.\n3) Rata-rata peserta per kegiatan = 60 / 5 = 12 siswa, bukan 15 siswa -> Salah.',
        options: [
          { key: 'A', text: 'Selisih peserta Pramuka dan Paduan Suara adalah 12 siswa.', isCorrect: true, correctCategory: 'Benar', categoryLabel: 'Benar|Salah' },
          { key: 'B', text: 'Jumlah peserta Futsal dua kali lipat jumlah peserta Paduan Suara.', isCorrect: true, correctCategory: 'Benar', categoryLabel: 'Benar|Salah' },
          { key: 'C', text: 'Rata-rata jumlah peserta untuk setiap jenis ekstrakurikuler adalah 15 siswa.', isCorrect: false, correctCategory: 'Salah', categoryLabel: 'Benar|Salah' },
        ],
      },
      {
        code: 'MAT-020',
        subjectCode: 'MAT',
        materialCode: 'MAT-BIL',
        submaterial: 'Konversi Satuan Berat & Harga',
        competency: 'Menyelesaikan masalah gabungan operasi bilangan dan tabel',
        type: 'pg',
        difficulty: 'sulit',
        cognitive: 'L3_penalaran',
        stimulusKey: 'MAT_STIM_1',
        questionText: 'Berdasarkan Tabel Hasil Panen Sayur Kebun Sekolah, berapakah selisih total pendapatan antara penjualan Kangkung dan Sawi?',
        explanation: 'Langkah 1: Pendapatan Kangkung = 15 × Rp6.000 = Rp90.000.\nLangkah 2: Pendapatan Sawi = 10 × Rp7.500 = Rp75.000.\nLangkah 3: Selisih = Rp90.000 − Rp75.000 = Rp15.000.',
        options: [
          { key: 'A', text: 'Rp12.500', isCorrect: false },
          { key: 'B', text: 'Rp15.000', isCorrect: true },
          { key: 'C', text: 'Rp20.000', isCorrect: false },
          { key: 'D', text: 'Rp25.000', isCorrect: false },
        ],
      },
    ];

    const insertQuestion = db.prepare(
      `INSERT INTO question_bank
        (code, subject_id, material_id, submaterial, competency, question_type, difficulty, cognitive_level, stimulus_id, question_text, explanation, source, status, weight, is_ai_generated, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Tim Guru TKA Smart Class 6', 'aktif', 1, 0, ?)`
    );
    const insertOption = db.prepare(
      `INSERT INTO question_options (question_id, option_key, option_text, category_label, is_correct, correct_category, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );

    const binQuestionIds: number[] = [];
    const matQuestionIds: number[] = [];

    for (const q of questionsSeed) {
      const subjId = q.subjectCode === 'BIN' ? binSubjId : matSubjId;
      const matId = materialMap.get(q.materialCode)!;
      const stimId = q.stimulusKey ? stimuliIds.get(q.stimulusKey) ?? null : null;
      const creatorId = q.subjectCode === 'BIN' ? guru1UserId : guru2UserId;

      const qRes = insertQuestion.run(
        q.code,
        subjId,
        matId,
        q.submaterial,
        q.competency,
        q.type,
        q.difficulty,
        q.cognitive,
        stimId,
        q.questionText,
        q.explanation,
        creatorId
      );
      const qId = Number(qRes.lastInsertRowid);
      if (q.subjectCode === 'BIN') {
        binQuestionIds.push(qId);
      } else {
        matQuestionIds.push(qId);
      }

      q.options.forEach((opt, idx) => {
        insertOption.run(
          qId,
          opt.key,
          opt.text,
          opt.categoryLabel ?? 'Benar|Salah',
          opt.isCorrect ? 1 : 0,
          opt.correctCategory ?? null,
          idx + 1
        );
      });
    }

    // 7. Exam Packages (3 requested + 1 teacher quiz)
    const insertPkg = db.prepare(
      `INSERT INTO exam_packages
        (title, subject_id, description, class_id, mode, question_count, duration_minutes, max_attempts, access_code, shuffle_questions, shuffle_options, show_discussion, min_score, status, created_by, created_by_role)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'aktif', ?, ?)`
    );
    const insertPkgQ = db.prepare(
      `INSERT INTO exam_questions (package_id, question_id, sort_order, points) VALUES (?, ?, ?, 1)`
    );

    // Paket 1: Latihan Bahasa Indonesia (10 soal)
    const pkgBinId = Number(
      insertPkg.run(
        'Latihan TKA Bahasa Indonesia: Literasi Membaca',
        binSubjId,
        'Paket latihan pemahaman teks informasi, ide pokok, makna kata, teks sastra, dan interpretasi tabel untuk kelas 6 SD/MI.',
        classId,
        'latihan',
        10,
        0,
        10,
        'BIN6A',
        0,
        0,
        'immediate',
        75,
        guru1UserId,
        'guru'
      ).lastInsertRowid
    );
    binQuestionIds.slice(0, 10).forEach((qId, idx) => insertPkgQ.run(pkgBinId, qId, idx + 1));

    // Paket 2: Latihan Matematika (10 soal)
    const pkgMatId = Number(
      insertPkg.run(
        'Latihan TKA Matematika: Numerasi & Penalaran',
        matSubjId,
        'Paket latihan bilangan cacah, pecahan, FPB & KPK, bangun datar/ruang, dan interpretasi data kelas 6 SD/MI.',
        classId,
        'latihan',
        10,
        0,
        10,
        'MAT6A',
        0,
        0,
        'immediate',
        75,
        guru2UserId,
        'guru'
      ).lastInsertRowid
    );
    matQuestionIds.slice(0, 10).forEach((qId, idx) => insertPkgQ.run(pkgMatId, qId, idx + 1));

    // Paket 3: Simulasi TKA Kelas 6 (20 soal gabungan 10 BIN + 10 MAT)
    const pkgSimId = Number(
      insertPkg.run(
        'Simulasi TKA Kelas 6 SD/MI — Paket Terpadu',
        null,
        'Simulasi ujian berbasis komputer berbatas waktu (45 menit) mencakup soal literasi Bahasa Indonesia dan numerasi Matematika (PG, PGK Multiple Selection, & PGK Kategori).',
        classId,
        'simulasi',
        20,
        45,
        3,
        'TKA6A',
        1,
        0,
        'after_exam',
        75,
        adminUserId,
        'admin'
      ).lastInsertRowid
    );
    const simQuestions = [...binQuestionIds.slice(10, 20), ...matQuestionIds.slice(10, 20)];
    simQuestions.forEach((qId, idx) => insertPkgQ.run(pkgSimId, qId, idx + 1));

    // Paket 4: Ulangan Harian Matematika Guru
    const pkgUlanganId = Number(
      insertPkg.run(
        'Ulangan Harian Matematika: Pecahan, FPB/KPK & Geometri',
        matSubjId,
        'Ulangan harian terpantau guru dengan batas waktu 30 menit.',
        classId,
        'ulangan',
        8,
        30,
        1,
        'ULMAT6A',
        0,
        0,
        'after_exam',
        75,
        guru2UserId,
        'guru'
      ).lastInsertRowid
    );
    matQuestionIds.slice(3, 11).forEach((qId, idx) => insertPkgQ.run(pkgUlanganId, qId, idx + 1));

    // 8. Seed realistic completed exam sessions for first 5 demo students so dashboards show charts & analytics right away
    const seedSampleSession = (
      studentId: number,
      packageId: number,
      qIds: number[],
      accuracyRate: number
    ) => {
      const sRes = db
        .prepare(
          `INSERT INTO exam_sessions (package_id, student_id, attempt_number, mode, status, question_order_json, started_at, submitted_at, duration_seconds)
           VALUES (?, ?, 1, 'latihan', 'submitted', ?, datetime('now', '-2 days'), datetime('now', '-2 days', '+14 minutes'), 840)`
        )
        .run(packageId, studentId, JSON.stringify(qIds));
      const sessionId = Number(sRes.lastInsertRowid);

      const insAns = db.prepare(
        `INSERT INTO student_answers (session_id, question_id, answer_json, is_flagged) VALUES (?, ?, ?, 0)`
      );

      qIds.forEach((qId, idx) => {
        const qRow = db
          .prepare('SELECT question_type FROM question_bank WHERE id = ?')
          .get(qId) as { question_type: string };
        const opts = db
          .prepare('SELECT * FROM question_options WHERE question_id = ? ORDER BY sort_order ASC')
          .all(qId) as Array<{
          option_key: string;
          is_correct: number;
          correct_category: string | null;
        }>;

        const shouldBeCorrect = (idx + 1) / qIds.length <= accuracyRate;
        let ansVal: unknown = null;

        if (qRow.question_type === 'pg') {
          const target = shouldBeCorrect
            ? opts.find((o) => o.is_correct === 1)
            : opts.find((o) => o.is_correct === 0);
          ansVal = target?.option_key ?? 'A';
        } else if (qRow.question_type === 'pgk_multi') {
          ansVal = shouldBeCorrect
            ? opts.filter((o) => o.is_correct === 1).map((o) => o.option_key)
            : [opts[0]?.option_key ?? 'A'];
        } else if (qRow.question_type === 'menjodohkan') {
          const obj: Record<string, string> = {};
          opts.forEach((o, oIdx) => {
            if (shouldBeCorrect) {
              obj[o.option_key] = o.correct_category ?? '';
            } else {
              const swapped = opts[(oIdx + 1) % opts.length];
              obj[o.option_key] = swapped?.correct_category ?? o.correct_category ?? '';
            }
          });
          ansVal = obj;
        } else {
          const obj: Record<string, string> = {};
          opts.forEach((o, oIdx) => {
            obj[o.option_key] = shouldBeCorrect
              ? o.correct_category ?? 'Benar'
              : oIdx === 0
                ? o.correct_category === 'Benar'
                  ? 'Salah'
                  : 'Benar'
                : o.correct_category ?? 'Benar';
          });
          ansVal = obj;
        }
        insAns.run(sessionId, qId, JSON.stringify(ansVal));
      });

      gradeAndFinalizeSession(sessionId);
    };

    const bin10 = binQuestionIds.slice(0, 10);
    const mat10 = matQuestionIds.slice(0, 10);
    const accuraciesBin = [0.8, 0.9, 0.7, 0.85, 0.6];
    const accuraciesMat = [0.7, 0.8, 0.6, 0.9, 0.75];

    for (let i = 0; i < 5; i++) {
      seedSampleSession(studentIds[i], pkgBinId, bin10, accuraciesBin[i]);
      seedSampleSession(studentIds[i], pkgMatId, mat10, accuraciesMat[i]);
    }

    db.prepare(
      `INSERT INTO activity_logs (user_id, role, action, entity_type, entity_id, details)
       VALUES (?, 'admin', 'SEED_DEMO', 'system', '1', 'Inisialisasi data demo TKA SMART CLASS 6 berhasil.')`
    ).run(adminUserId);
  });

  tx();
}

export function ensureMenjodohkanDemoQuestions(): void {
  const existingCnt = (
    db.prepare("SELECT COUNT(*) AS cnt FROM question_bank WHERE question_type = 'menjodohkan'").get() as {
      cnt: number;
    }
  ).cnt;
  if (existingCnt > 0) {
    return;
  }

  const binSubj = db.prepare("SELECT id FROM subjects WHERE code = 'BIN'").get() as { id: number } | undefined;
  const matSubj = db.prepare("SELECT id FROM subjects WHERE code = 'MAT'").get() as { id: number } | undefined;
  if (!binSubj || !matSubj) return;

  const binMat = db
    .prepare('SELECT id, competency FROM materials WHERE subject_id = ? ORDER BY id ASC LIMIT 1')
    .get(binSubj.id) as { id: number; competency: string } | undefined;
  const matMat = db
    .prepare('SELECT id, competency FROM materials WHERE subject_id = ? ORDER BY id ASC LIMIT 1')
    .get(matSubj.id) as { id: number; competency: string } | undefined;
  if (!binMat || !matMat) return;

  const teacher = db
    .prepare("SELECT id FROM users WHERE role IN ('guru', 'admin') ORDER BY id ASC LIMIT 1")
    .get() as { id: number } | undefined;
  const creatorId = teacher?.id ?? null;

  const tx = db.transaction(() => {
    const insertQ = db.prepare(
      `INSERT OR IGNORE INTO question_bank
        (code, subject_id, material_id, submaterial, competency, question_type, difficulty, cognitive_level, stimulus_id, question_text, explanation, source, status, weight, is_ai_generated, created_by)
       VALUES (?, ?, ?, ?, ?, 'menjodohkan', ?, ?, NULL, ?, ?, 'Tim Guru TKA Smart Class 6', 'aktif', 1, 0, ?)`
    );
    const insertOpt = db.prepare(
      `INSERT INTO question_options (question_id, option_key, option_text, category_label, is_correct, correct_category, sort_order)
       VALUES (?, ?, ?, 'Menjodohkan', 1, ?, ?)`
    );

    const resBin = insertQ.run(
      'BIN-MJD-01',
      binSubj.id,
      binMat.id,
      'Makna Ungkapan & Kata Kontekstual',
      'Menentukan makna ungkapan dan kosakata baku dalam konteks kalimat',
      'sedang',
      'L1_pemahaman',
      'Pasangkan ungkapan pada kolom kiri dengan makna yang tepat pada kolom kanan!',
      'A. "Banting tulang" bermakna bekerja keras.\nB. "Ringan tangan" bermakna suka menolong.\nC. "Buah hati" bermakna anak kesayangan.\nD. "Rendah hati" bermakna tidak sombong.',
      creatorId
    );
    if (resBin.changes > 0) {
      const qId = Number(resBin.lastInsertRowid);
      const pairs = [
        ['A', 'Banting tulang', 'Bekerja keras'],
        ['B', 'Ringan tangan', 'Suka menolong'],
        ['C', 'Buah hati', 'Anak kesayangan'],
        ['D', 'Rendah hati', 'Tidak sombong'],
      ];
      pairs.forEach(([k, left, right], i) => insertOpt.run(qId, k, left, right, i + 1));
    }

    const resMat = insertQ.run(
      'MAT-MJD-01',
      matSubj.id,
      matMat.id,
      'Pecahan, Desimal & Persen Senilai',
      'Menghubungkan bentuk pecahan biasa, desimal, dan persen yang senilai',
      'sedang',
      'L2_penerapan',
      'Pasangkan pecahan pada kolom kiri dengan bentuk desimal atau persen yang senilai pada kolom kanan!',
      'A. 1/2 = 50% (0,5).\nB. 1/4 = 25% (0,25).\nC. 3/4 = 0,75 (75%).\nD. 1/5 = 20% (0,2).',
      creatorId
    );
    if (resMat.changes > 0) {
      const qId = Number(resMat.lastInsertRowid);
      const pairs = [
        ['A', '1/2', '50%'],
        ['B', '1/4', '25%'],
        ['C', '3/4', '0,75'],
        ['D', '1/5', '20%'],
      ];
      pairs.forEach(([k, left, right], i) => insertOpt.run(qId, k, left, right, i + 1));
    }
  });

  tx();
}
