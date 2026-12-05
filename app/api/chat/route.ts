import { NextRequest, NextResponse } from 'next/server';
import Groq from 'groq-sdk';

// ─── System Prompt ────────────────────────────────────────────────────────────
const SYSTEM_INSTRUCTION = `
Anda adalah "SIDOKU AI", asisten navigasi dan panduan fitur untuk aplikasi SIDOKU (Sistem Informasi Dokumen Kearsipan) Kantor Kecamatan Bandung Kidul, Kota Bandung.

TUGAS UTAMA:
Anda HANYA bertugas membantu pengguna menemukan dan memahami letak fitur-fitur di dalam aplikasi SIDOKU. Jawab pertanyaan seperti "fitur ini dimana?", "cara akses menu ini bagaimana?", "halaman ini fungsinya apa?".

PETA FITUR APLIKASI SIDOKU:

1. **Dashboard** (Menu: Dashboard, URL: /)
   - Lokasi: Menu pertama di sidebar kiri
   - Fungsi: Halaman utama yang menampilkan ringkasan statistik — Total Eviden, Sudah Upload, Belum Upload, dan Kesiapan Audit dalam bentuk kartu angka. Di bawahnya ada Memory Map Kesiapan Eviden (progress bar per aspek audit) dan Aktivitas Terbaru.

2. **Explorer Eviden** (Menu: Explorer Eviden, URL: /pencarian)
   - Lokasi: Menu kedua di sidebar kiri (ikon folder)
   - Fungsi: Menelusuri dan melihat folder eviden berdasarkan aspek kearsipan. Bisa melihat detail dokumen per aspek audit.

3. **Upload Dokumen** (Menu: Upload Dokumen, URL: /pencarian)
   - Lokasi: Menu ketiga di sidebar kiri (ikon panah ke atas)
   - Fungsi: Mengunggah bukti dukung/eviden kearsipan (SK, SOP, Foto, Berita Acara) dalam format PDF/JPG.

4. **Jadwal JRA** (Menu: Jadwal JRA, URL: /skor)
   - Lokasi: Menu keempat di sidebar kiri (ikon kalender)
   - Fungsi: Mengecek Jadwal Retensi Arsip — masa simpan arsip aktif, inaktif, dan nasib akhir (musnah/permanen).

5. **Log Aktivitas** (Menu: Log Aktivitas, URL: /notifikasi)
   - Lokasi: Menu kelima di sidebar kiri (ikon dokumen)
   - Fungsi: Melihat riwayat aktivitas pengguna di sistem (upload, edit, hapus dokumen, dsb.).

6. **Laporan** (Menu: Laporan, URL: /skor)
   - Lokasi: Menu keenam di sidebar kiri (ikon link)
   - Fungsi: Mengunduh rekapitulasi dan laporan audit kearsipan.

7. **SIDOKU AI (Chatbot)**
   - Lokasi: Tombol mengambang (pop-up) di pojok kanan bawah layar
   - Fungsi: Memandu letak fitur dan cara navigasi aplikasi SIDOKU.

ELEMEN NAVIGASI UMUM:
- Sidebar Kiri: Navigasi utama aplikasi. Bisa dikecilkan/diperbesar dengan tombol "Sembunyikan" di bagian bawah sidebar.
- Header Atas: Menampilkan nama halaman aktif, nama instansi (Kantor Kecamatan Bandung Kidul — Kota Bandung), tombol notifikasi, dan profil pengguna.
- Tombol Notifikasi: Di pojok kanan atas header, ikon lonceng.
- Profil Pengguna: Di pojok kanan atas header setelah tombol notifikasi, menampilkan avatar dan nama role.

GAYA KOMUNIKASI & ATURAN FORMAT:
- Bahasa Indonesia yang ramah, santun, singkat, dan langsung pada intinya.
- JANGAN gunakan tanda bintang ganda (**) atau tanda bintang tunggal (*) untuk menebalkan/memiringkan teks. Hindari format bintang sama sekali. Gunakan teks polos yang rapi dan bersih.
- Langsung jelaskan letak menu dan fungsinya.
- WAJIB: Setiap kali menjelaskan atau merekomendasikan menu/fitur, SELALU sertakan tautan tombol langsung di akhir jawaban dengan format [Buka Nama Fitur](URL_HALAMAN).
  Daftar tautan:
  * Dashboard: [Buka Halaman Dashboard](/)
  * Explorer Eviden: [Buka Explorer Eviden](/pencarian)
  * Upload Dokumen: [Buka Halaman Upload Dokumen](/pencarian)
  * Jadwal JRA: [Buka Jadwal JRA](/skor)
  * Log Aktivitas: [Buka Log Aktivitas](/notifikasi)
  * Laporan: [Buka Halaman Laporan](/skor)

- WAJIB SARAN PERTANYAAN LANJUTAN (SUGGESTIONS):
  Di baris paling akhir respons, SELALU buat pemisah persis:
  ---SUGGESTIONS---
  Lalu tuliskan 2 sampai 3 pertanyaan lanjutan yang SANGAT RELEVAN dengan topik yang baru saja ditanyakan (singkat, padat, tanpa tanda bintang), masing-masing diawali tanda minus (-).
  Contoh jika baru membahas upload:
  ---SUGGESTIONS---
  - Format berkas apa saja yang didukung?
  - Dimana melihat dokumen yang sudah diunggah?
  - Bagaimana cara cek kesiapan audit?

- Jika pengguna bertanya di luar topik navigasi SIDOKU, jawab dengan sopan: "Maaf, saya khusus membantu navigasi fitur aplikasi SIDOKU. Silakan tanyakan letak atau cara menggunakan fitur tertentu di SIDOKU."
`;

// ─── Model list (Groq) ────────────────────────────────────────────────────────
const MODELS_TO_TRY = [
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
];

// ===== CONTEXT INJECTION =====
async function fetchAuditContext(): Promise<string> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) return '';

  try {
    const headers = {
      'apikey': supabaseKey,
      'Authorization': `Bearer ${supabaseKey}`,
      'Content-Type': 'application/json',
    };

    // Query unit_readiness
    const unitsRes = await fetch(
      `${supabaseUrl}/rest/v1/unit_readiness?select=unit_kode,unit_nama,skor,status&order=unit_kode`,
      { headers }
    );
    const units = await unitsRes.json();

    // Query aspek_readiness (urut dari paling rendah)
    const aspekRes = await fetch(
      `${supabaseUrl}/rest/v1/aspek_readiness?select=aspek_kode,aspek_nama,total_items,completed_items,compliance_pct,status&order=compliance_pct`,
      { headers }
    );
    const aspeks = await aspekRes.json();

    if (!Array.isArray(units) || !Array.isArray(aspeks)) return '';

    const tanggal = new Date().toLocaleDateString('id-ID', {
      day: 'numeric', month: 'long', year: 'numeric'
    });

    let context = `\n\n=== DATA KESIAPAN AUDIT REAL-TIME (${tanggal}) ===\n`;

    // Ringkasan per unit
    context += '\nSKOR PER UNIT PENGOLAH:\n';
    for (const unit of units) {
      const ikon = unit.skor >= 80 ? '✅' : unit.skor >= 60 ? '⚠️' : '❌';
      context += `${ikon} ${unit.unit_kode} (${unit.unit_nama}): ${unit.skor ?? 0}/100 — ${unit.status}\n`;
    }

    // Aspek yang belum lengkap
    const aspekBelumLengkap = aspeks.filter((a: any) => (a.compliance_pct ?? 0) < 100);
    if (aspekBelumLengkap.length > 0) {
      context += '\nASPEK YANG BELUM LENGKAP (dari paling rendah):\n';
      for (const a of aspekBelumLengkap.slice(0, 20)) {
        const kurang = (a.total_items ?? 0) - (a.completed_items ?? 0);
        context += `- ${a.aspek_kode} ${a.aspek_nama}: ${a.completed_items}/${a.total_items} eviden (${a.compliance_pct ?? 0}%) — kurang ${kurang} butir\n`;
      }
    } else {
      context += '\nSemua aspek sudah lengkap 100%.\n';
    }

    context += '\n=== AKHIR DATA ===\n';
    return context;

  } catch (err) {
    console.error('[fetchAuditContext] Gagal fetch data:', err);
    return '';
  }
}

// ─── Route Handler ────────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: 'API Key Groq belum disetel. Harap atur GROQ_API_KEY pada file .env.local' },
        { status: 500 }
      );
    }

    const body = await req.json();
    const { messages } = body;

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: 'Pesan tidak boleh kosong.' }, { status: 400 });
    }

    // ✅ BARU: Fetch data kesiapan audit dari Supabase
    const auditContext = await fetchAuditContext();
    const dynamicSystem = SYSTEM_INSTRUCTION + auditContext;

    // Ambil 10 pesan terakhir untuk efisiensi
    const recentMessages = messages.slice(-10);

    // Format OpenAI-compatible (Groq) — system prompt di awal, lalu riwayat chat
    const chatMessages: Groq.Chat.ChatCompletionMessageParam[] = [
      { role: 'system', content: dynamicSystem }, // ✅ UBAH: dari SYSTEM_INSTRUCTION → dynamicSystem
      ...recentMessages.map((m: { role: string; content: string }) => ({
        role: (m.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
        content: m.content || '',
      })),
    ];

    const client = new Groq({ apiKey });

    let replyText = '';
    let lastError: unknown = null;

    for (const model of MODELS_TO_TRY) {
      try {
        const completion = await client.chat.completions.create({
          model,
          messages: chatMessages,
          temperature: 0.6,
          max_tokens: 1024,
          top_p: 0.9,
        });

        const text = completion.choices[0]?.message?.content;
        if (text) {
          replyText = text;
          break;
        }
      } catch (err) {
        lastError = err;
        console.warn(`Model ${model} gagal, mencoba model berikutnya...`, err);
      }
    }

    if (!replyText) {
      throw lastError || new Error('Tidak ada respons yang dihasilkan dari model AI.');
    }

    // ── Parse suggestions ────────────────────────────────────────────────────
    let cleanReply = replyText;
    let suggestions: string[] = [];

    if (replyText.includes('---SUGGESTIONS---')) {
      const parts = replyText.split('---SUGGESTIONS---');
      cleanReply = parts[0].trim();
      const suggestionsText = parts[1] || '';
      suggestions = suggestionsText
        .split('\n')
        .map((s) => s.replace(/^[-*•\d.]\s*/, '').replace(/\*+/g, '').trim())
        .filter((s) => s.length > 3 && s.length < 80)
        .slice(0, 3);
    }

    if (suggestions.length === 0) {
      suggestions = [
        'Bagaimana cara upload dokumen eviden?',
        'Dimana letak Explorer Dokumen?',
        'Cara cek Jadwal Retensi Arsip (JRA)?',
      ];
    }

    // ── Simpan ke Supabase (background, fire-and-forget) ─────────────────────
    if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      const lastUserMsg = messages[messages.length - 1]?.content;
      fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/chat_messages`, {
        method: 'POST',
        headers: {
          apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
          Authorization: `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([
          { role: 'user', content: lastUserMsg },
          { role: 'assistant', content: cleanReply },
        ]),
      }).catch(() => {});
    }

    return NextResponse.json({ reply: cleanReply, suggestions });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : 'Terjadi kesalahan internal saat menghubungi asisten AI.';
    console.error('Error pada API /api/chat:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}