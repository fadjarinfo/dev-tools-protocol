// src/content-intelligence/stopwords.js

/**
 * Hardcoded stopword list (ID + EN)
 * 
 * PRINSIP: Lebih baik under-filter daripada over-filter.
 * Hanya masukkan kata yang TIDAK PERNAH bermakna dalam pencarian konten.
 * Jika ragu, JANGAN masukkan.
 * 
 * Contoh kata yang DIHAPUS karena masih bermakna:
 * - membuat, cara, menggunakan, melakukan (action verbs = intent signals)
 * - make, how, using, get (same reason)
 * - berikut, contoh, jenis, macam (content structure signals)
 */
export const STOPWORDS = new Set([
  // === Bahasa Indonesia ===
  // Pronouns & determiners
  'yang', 'ini', 'itu', 'tersebut', 'sendiri', 'sama', 'lain',
  // Conjunctions
  'dan', 'atau', 'serta', 'tetapi', 'namun', 'juga',
  // Prepositions
  'di', 'ke', 'dari', 'pada', 'oleh', 'untuk', 'dengan', 'antara', 'tanpa',
  // Auxiliary verbs (bukan action verbs)
  'adalah', 'akan', 'sudah', 'telah', 'masih', 'harus', 'dapat', 'boleh', 'mungkin',
  // Negation
  'tidak',
  // Question words (kecuali yang jadi keyword seperti "apa itu X")
  'jika', 'agar', 'supaya', 'sehingga', 'karena',
  // Filler / non-content
  'ada', 'hanya', 'lebih', 'lagi', 'setelah', 'sebelum', 'saat', 'ketika',
  'seperti', 'menjadi', 'memiliki', 'ingin', 'perlu', 'sangat', 'paling',
  'hal', 'dapat',

  // === English ===
  // Articles & determiners
  'the', 'a', 'an', 'this', 'that', 'these', 'those', 'my', 'your', 'our', 'its',
  // Conjunctions
  'and', 'or', 'but', 'nor', 'as', 'if', 'then', 'than', 'also',
  // Prepositions
  'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from', 'into', 'through',
  'above', 'after', 'before', 'between', 'under', 'until', 'up', 'over', 'out',
  // Auxiliary verbs (bukan action verbs)
  'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did',
  'will', 'would', 'could', 'should', 'may', 'might', 'can', 'must',
  // Negation
  'not', 'no',
  // Pronouns
  'it', 'they', 'them', 'their', 'we', 'us', 'she', 'he', 'you',
  // Filler / non-content
  'too', 'very', 'just', 'about', 'again', 'all', 'any', 'both', 'each',
  'few', 'here', 'more', 'most', 'much', 'new', 'now', 'only', 'other',
  'own', 'same', 'some', 'such', 'what', 'when', 'where', 'which', 'while',
  'who', 'whom', 'why', 'how', 'so', 'let', 'got', 'get'
]);