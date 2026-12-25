export type ConversionLanguage = {

  code: string
  name: string

  native: string

  flag?: string
}

export const CONVERSION_LANGUAGES: readonly ConversionLanguage[] = [
  { code: 'en', name: 'English', native: 'English', flag: 'us' },
  { code: 'es', name: 'Spanish', native: 'Español', flag: 'es' },
  { code: 'fr', name: 'French', native: 'Français', flag: 'fr' },
  { code: 'de', name: 'German', native: 'Deutsch', flag: 'de' },
  { code: 'it', name: 'Italian', native: 'Italiano', flag: 'it' },
  { code: 'pt', name: 'Portuguese', native: 'Português', flag: 'br' },
  { code: 'nl', name: 'Dutch', native: 'Nederlands', flag: 'nl' },
  { code: 'sv', name: 'Swedish', native: 'Svenska', flag: 'se' },
  { code: 'da', name: 'Danish', native: 'Dansk', flag: 'dk' },
  { code: 'no', name: 'Norwegian', native: 'Norsk', flag: 'no' },
  { code: 'fi', name: 'Finnish', native: 'Suomi', flag: 'fi' },
  { code: 'pl', name: 'Polish', native: 'Polski', flag: 'pl' },
  { code: 'cs', name: 'Czech', native: 'Čeština', flag: 'cz' },
  { code: 'ro', name: 'Romanian', native: 'Română', flag: 'ro' },
  { code: 'hu', name: 'Hungarian', native: 'Magyar', flag: 'hu' },
  { code: 'el', name: 'Greek', native: 'Ελληνικά', flag: 'gr' },
  { code: 'uk', name: 'Ukrainian', native: 'Українська', flag: 'ua' },
  { code: 'ru', name: 'Russian', native: 'Русский', flag: 'ru' },
  { code: 'tr', name: 'Turkish', native: 'Türkçe', flag: 'tr' },
  { code: 'ar', name: 'Arabic', native: 'العربية', flag: 'sa' },
  { code: 'he', name: 'Hebrew', native: 'עברית', flag: 'il' },
  { code: 'fa', name: 'Persian', native: 'فارسی', flag: 'ir' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी', flag: 'in' },
  { code: 'bn', name: 'Bengali', native: 'বাংলা', flag: 'bd' },
  { code: 'ur', name: 'Urdu', native: 'اردو', flag: 'pk' },
  { code: 'th', name: 'Thai', native: 'ไทย', flag: 'th' },
  { code: 'vi', name: 'Vietnamese', native: 'Tiếng Việt', flag: 'vn' },
  { code: 'id', name: 'Indonesian', native: 'Bahasa Indonesia', flag: 'id' },
  { code: 'ms', name: 'Malay', native: 'Bahasa Melayu', flag: 'my' },
  { code: 'tl', name: 'Filipino', native: 'Filipino', flag: 'ph' },
  { code: 'sw', name: 'Swahili', native: 'Kiswahili', flag: 'ke' },
  { code: 'zh', name: 'Chinese', native: '中文', flag: 'cn' },
  { code: 'ja', name: 'Japanese', native: '日本語', flag: 'jp' },
  { code: 'ko', name: 'Korean', native: '한국어', flag: 'kr' },
]

export const languageOf = (code: string | undefined, languages = CONVERSION_LANGUAGES) =>
  code === undefined
    ? undefined
    : (languages.find((language) => language.code === code) ??
      languages.find((language) => language.code === code.split('-')[0]))

const COUNTRY_ALIASES: Readonly<Record<string, readonly string[]>> = {
  gb: ['uk', 'britain', 'great britain', 'england', 'scotland', 'wales', 'british'],
  us: ['usa', 'america', 'united states of america'],
  eu: ['europe', 'eurozone', 'european union'],
  ae: ['uae', 'emirates'],
  kr: ['south korea'],
  nl: ['holland'],
  cz: ['czech republic'],
  cn: ['prc'],
}

const regions =
  typeof Intl.DisplayNames === 'function'
    ? new Intl.DisplayNames(['en'], { type: 'region' })
    : undefined

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase()

const distance = (a: string, b: string) => {
  const rows = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (__, j) => (i === 0 ? j : j === 0 ? i : 0)),
  )
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let best = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        best = Math.min(best, rows[i - 2]![j - 2]! + 1)
      rows[i]![j] = best
    }
  return rows[a.length]![b.length]!
}

const termsOf = new WeakMap<ConversionLanguage, string[]>()
const terms = (language: ConversionLanguage) => {
  let found = termsOf.get(language)
  if (!found) {
    const country = language.flag
    found = [
      language.name,
      language.native,
      language.code,
      ...(country
        ? [regions?.of(country.toUpperCase()) ?? '', ...(COUNTRY_ALIASES[country] ?? [])]
        : []),
    ]
      .filter(Boolean)
      .map(fold)
    termsOf.set(language, found)
  }
  return found
}

export const matchesLanguage = (language: ConversionLanguage, query: string) => {
  const wanted = fold(query.trim())
  if (wanted === '') return true
  const slips = wanted.length >= 7 ? 2 : wanted.length >= 4 ? 1 : 0
  return terms(language).some(
    (term) =>
      term.includes(wanted) ||
      (slips > 0 &&
        term.split(/\s+/).some((word) =>

          [-1, 0, 1].some(
            (extra) => distance(wanted, word.slice(0, wanted.length + extra)) <= slips,
          ),
        )),
  )
}

export const CURRENCY_FLAGS: Readonly<Record<string, string>> = {
  USD: 'us',
  EUR: 'eu',
  GBP: 'gb',
  JPY: 'jp',
  CAD: 'ca',
  AUD: 'au',
  CHF: 'ch',
  CNY: 'cn',
  INR: 'in',
  MXN: 'mx',
  KRW: 'kr',
  BRL: 'br',
  SEK: 'se',
  NOK: 'no',
  DKK: 'dk',
  PLN: 'pl',
  TRY: 'tr',
  ZAR: 'za',
  SGD: 'sg',
  HKD: 'hk',
  NZD: 'nz',
}
