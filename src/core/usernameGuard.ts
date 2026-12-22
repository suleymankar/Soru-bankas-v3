export interface UsernameValidationResult {
  valid: boolean;
  normalized: string;
  reason?: string;
}

const TURKISH_MAP: Record<string, string> = {
  ç: 'c',
  ğ: 'g',
  ı: 'i',
  İ: 'i',
  i: 'i',
  ö: 'o',
  ş: 's',
  ü: 'u',
  Ç: 'c',
  Ğ: 'g',
  I: 'i',
  Ö: 'o',
  Ş: 's',
  Ü: 'u',
};

export function normalizeForGuard(input: string): string {
  const folded = Array.from(input)
    .map((ch) => TURKISH_MAP[ch] ?? ch)
    .join('')
    .toLowerCase();

  return folded
    .replace(/1/g, 'i')
    .replace(/0/g, 'o')
    .replace(/3/g, 'e')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/5/g, 's')
    .replace(/4/g, 'a')
    .replace(/[^a-z0-9]/g, '');
}

const CONTACT_PATTERNS: { regex: RegExp; message: string }[] = [
  { regex: /@/, message: 'Kullanıcı adında e-posta veya "@" işareti kullanılamaz.' },
  {
    regex: /(\.com|\.net|\.org|\.tr|t\.me|wa\.me|http:\/\/|https:\/\/|www\.)/i,
    message: 'Kullanıcı adında web adresi veya bağlantı paylaşılamaz.',
  },
  {
    regex: /\d{7,}/,
    message: 'Kullanıcı adında telefon veya iletişim numarası (7+ ardışık rakam) kullanılamaz.',
  },
];

export function validateUsername(raw: string, bannedWords: string[]): UsernameValidationResult {
  const trimmed = raw.trim();
  const normalized = normalizeForGuard(trimmed);

  if (trimmed.length < 3 || trimmed.length > 24) {
    return {
      valid: false,
      normalized,
      reason: 'Kullanıcı adı en az 3, en fazla 24 karakter olmalıdır.',
    };
  }

  for (const pattern of CONTACT_PATTERNS) {
    if (pattern.regex.test(trimmed)) {
      return { valid: false, normalized, reason: pattern.message };
    }
  }

  // Boşluk veya tire ile bölünmüş 7+ rakam kontrolü (ör. 0532 123 45 67)
  const digitsOnly = trimmed.replace(/\D/g, '');
  if (digitsOnly.length >= 7) {
    return {
      valid: false,
      normalized,
      reason: 'Kullanıcı adında telefon numarası veya 7+ rakam kullanılamaz.',
    };
  }

  for (const word of bannedWords) {
    const cleanBan = normalizeForGuard(word);
    if (cleanBan.length >= 3 && normalized.includes(cleanBan)) {
      return {
        valid: false,
        normalized,
        reason: 'Bu kullanıcı adı topluluk kurallarına uymayan bir ifade içeriyor.',
      };
    }
  }

  return { valid: true, normalized };
}
