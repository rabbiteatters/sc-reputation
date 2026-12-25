/**
 * The language pack chosen in SC Package Router. Both sites share one address, so
 * the browser lets this page read it. It only sets the language used to read
 * screenshots.
 */

export type LanguagePackSource =
  | { kind: 'file'; fileName: string }
  | { kind: 'github'; input: string; rawUrl: string; path: string }

export interface LanguagePackInfo {
  name: string
  source: LanguagePackSource
  loadedAt: number
  keyCount: number
}

export interface LanguagePack extends LanguagePackInfo {
  /** Lower-cased key → raw value */
  strings: Map<string, string>
}

/** `key=value` lines; `key,P=` marks a placeholder string in CIG's files. */
export function parseGlobalIni(text: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const eq = line.indexOf('=')
    if (eq <= 0 || line[0] === ';' || line[0] === '#') continue
    const key = line.slice(0, eq).trim().replace(/,P$/i, '')
    if (!key || /\s/.test(key)) continue
    out.set(key.toLowerCase(), line.slice(eq + 1))
  }
  return out
}

export function buildLanguagePack(
  text: string,
  name: string,
  source: LanguagePackSource,
  loadedAt = Date.now(),
): LanguagePack {
  const strings = parseGlobalIni(text)
  if (!strings.size) throw new Error('No key=value lines found — is this a global.ini?')
  return { name, source, loadedAt, keyCount: strings.size, strings }
}

// ---------------------------------------------------------------------------
// Persistence, written by SC Package Router

const DB_NAME = 'sc-packages-language-pack'
const STORE = 'pack'
const KEY = 'active'

type StoredPack = { info: LanguagePackInfo; text: string }

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'))
  })
}

export async function loadStoredLanguagePack(): Promise<LanguagePack | null> {
  try {
    const db = await openDb()
    const stored = await new Promise<StoredPack | undefined>((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY)
      req.onsuccess = () => resolve(req.result as StoredPack | undefined)
      req.onerror = () => reject(req.error ?? new Error('Failed to load language pack'))
    })
    db.close()
    if (!stored?.info || typeof stored.text !== 'string') return null
    return buildLanguagePack(stored.text, stored.info.name, stored.info.source, stored.info.loadedAt)
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Active pack

let active: LanguagePack | null = null

export function getLanguagePack(): LanguagePack | null {
  return active
}

export function setLanguagePack(pack: LanguagePack | null): void {
  active = pack
}

// ---------------------------------------------------------------------------
// Screenshot (Tesseract) language

const FOLDER_LANG: Array<[RegExp, string]> = [
  [/chinese.*(?:tradition|taiwan|hong)|zh[-_]?(?:tw|hant)/i, 'chi_tra'],
  [/chinese|zh[-_]?(?:cn|hans)?\b/i, 'chi_sim'],
  [/japanese|\bja\b/i, 'jpn'],
  [/korean|\bko\b/i, 'kor'],
  [/russian|\bru\b/i, 'rus'],
  [/ukrain/i, 'ukr'],
  [/german|deutsch|\bde\b/i, 'deu'],
  [/french|fran[cç]ais|\bfr\b/i, 'fra'],
  [/spanish|espa[nñ]ol|\bes\b/i, 'spa'],
  [/italian|italiano|\bit\b/i, 'ita'],
  [/portugu/i, 'por'],
  [/polish|polski|\bpl\b/i, 'pol'],
  [/turkish|t[uü]rk/i, 'tur'],
  [/czech|[cč]e[sš]tina/i, 'ces'],
  [/dutch|nederlands/i, 'nld'],
]

const SCRIPT_LANG: Array<[RegExp, string]> = [
  [/[\uac00-\ud7af]/, 'kor'],
  [/[\u3040-\u30ff]/, 'jpn'],
  [/[\u4e00-\u9fff]/, 'chi_sim'],
  [/[\u0400-\u04ff]/, 'rus'],
]

/**
 * Tesseract languages for screenshots taken with this pack: English plus the
 * pack's language, from its folder name (`german_(germany)`) or its script.
 */
export function packOcrLanguages(pack: LanguagePack | null): string {
  if (!pack) return 'eng'
  const where = pack.source.kind === 'github' ? `${pack.source.path} ${pack.name}` : pack.source.fileName
  const folder = where.match(/localization\/([^/]+)\//i)?.[1] ?? where
  let lang = /english/i.test(folder) ? undefined : FOLDER_LANG.find(([re]) => re.test(folder))?.[1]
  if (!lang) {
    const sample = ['repscope_contractor_rank0', 'mission_item_0055', 'chaineddeliverymodule_drop_long_001']
      .map((k) => pack.strings.get(k) ?? '')
      .join(' ')
    lang = SCRIPT_LANG.find(([re]) => re.test(sample))?.[1]
  }
  return lang ? `eng+${lang}` : 'eng'
}
