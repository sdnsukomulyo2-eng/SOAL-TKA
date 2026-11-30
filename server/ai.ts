import { GoogleGenAI, Type } from '@google/genai';

export interface AiGenerateRequest {
  subjectName: string;
  materialName: string;
  submaterial: string;
  competency: string;
  count: number;
  questionType: 'pg' | 'pgk_multi' | 'pgk_kategori' | 'menjodohkan';
  difficulty: 'mudah' | 'sedang' | 'sulit';
  cognitiveLevel: 'L1_pemahaman' | 'L2_penerapan' | 'L3_penalaran';
  contextHint?: string;
}

export interface AiGeneratedQuestion {
  stimulusTitle?: string;
  stimulusContent?: string;
  questionText: string;
  options: Array<{
    key: string;
    text: string;
    isCorrect: boolean;
    correctCategory?: string;
  }>;
  explanation: string;
  competency: string;
  difficulty: string;
  questionType: string;
}

export async function generateQuestionsWithAI(
  params: AiGenerateRequest
): Promise<AiGeneratedQuestion[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY belum dikonfigurasi pada server. Silakan atur GEMINI_API_KEY pada panel Settings > Secrets.'
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const safeCount = Math.min(Math.max(Number(params.count) || 1, 1), 5);

  const typeInstruction =
    params.questionType === 'pg'
      ? 'Pilihan Ganda (4 opsi: A, B, C, D, tepat 1 opsi bernilai isCorrect=true).'
      : params.questionType === 'pgk_multi'
        ? 'Pilihan Ganda Kompleks Multiple Selection (4 pernyataan A, B, C, D, tepat 2 atau 3 pernyataan bernilai isCorrect=true).'
        : params.questionType === 'menjodohkan'
          ? 'Menjodohkan (4 pasangan dengan key A, B, C, D; field "text" diisi pernyataan/premis Kolom Kiri, field "correctCategory" diisi pasangan jawaban yang tepat dan unik pada Kolom Kanan, dan "isCorrect" diisi true).'
          : 'Pilihan Ganda Kompleks Kategori Benar/Salah (3 atau 4 pernyataan A, B, C, D; setiap opsi wajib mengisi correctCategory dengan "Benar" atau "Salah", dan isCorrect diisi true jika "Benar" atau false jika "Salah").';

  const prompt = `Buat ${safeCount} soal latihan TKA (Tes Kemampuan Akademik) untuk siswa KELAS 6 SD/MI di Indonesia.
Ketentuan Wajib:
1. Mata Pelajaran: ${params.subjectName}
2. Materi: ${params.materialName}${params.submaterial ? ` (${params.submaterial})` : ''}
3. Kompetensi yang diukur: ${params.competency}
4. Bentuk soal: ${typeInstruction}
5. Tingkat kesulitan: ${params.difficulty}
6. Level kognitif: ${params.cognitiveLevel}
${params.contextHint ? `7. Konteks/Stimulus tambahan yang diinginkan guru: ${params.contextHint}` : ''}

Aturan Kualitas Pedagogis Kelas 6 SD/MI:
- Gunakan bahasa Indonesia baku yang ramah anak SD kelas 6, jelas, dan tidak ambigu.
- Jangan memasukkan materi SMP/SMA (seperti aljabar variabel rumit, trigonometri, atau persamaan kuadrat).
- Untuk Matematika, sertakan pembahasan langkah demi langkah yang mudah diikuti siswa SD.
- Untuk Bahasa Indonesia, sertakan teks bacaan stimulus yang menarik (50-120 kata) pada stimulusContent dan jelaskan alasan jawaban merujuk langsung pada informasi teks.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'Anda adalah pakar asesmen pendidikan dan guru kelas 6 SD/MI berpengalaman di Indonesia yang menyusun soal TKA akurat, bebas salah konsep, dan sesuai kurikulum SD.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            stimulusTitle: {
              type: Type.STRING,
              description: 'Judul singkat teks bacaan atau konteks stimulus (opsional jika soal tanpa bacaan).',
            },
            stimulusContent: {
              type: Type.STRING,
              description: 'Teks bacaan atau deskripsi situasi masalah sehari-hari untuk stimulus soal.',
            },
            questionText: {
              type: Type.STRING,
              description: 'Teks pertanyaan utama yang jelas untuk siswa kelas 6 SD.',
            },
            options: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  key: { type: Type.STRING, description: 'Huruf opsi: A, B, C, atau D' },
                  text: { type: Type.STRING, description: 'Isi pilihan jawaban atau pernyataan' },
                  isCorrect: { type: Type.BOOLEAN, description: 'True jika benar / Benar' },
                  correctCategory: {
                    type: Type.STRING,
                    description:
                      'Untuk pgk_kategori isi "Benar" atau "Salah". Untuk menjodohkan isi pasangan jawaban Kolom Kanan yang tepat. Untuk PG/PGK multi boleh kosong.',
                  },
                },
                required: ['key', 'text', 'isCorrect'],
              },
            },
            explanation: {
              type: Type.STRING,
              description: 'Pembahasan lengkap dan mudah dipahami siswa kelas 6 SD.',
            },
            competency: { type: Type.STRING },
            difficulty: { type: Type.STRING },
            questionType: { type: Type.STRING },
          },
          required: ['questionText', 'options', 'explanation', 'competency'],
        },
      },
    },
  });

  const rawText = (response.text ?? '[]').trim();
  const parsed = JSON.parse(rawText) as AiGeneratedQuestion[];
  if (!Array.isArray(parsed)) {
    throw new Error('Format respons AI tidak sesuai.');
  }
  return parsed;
}
