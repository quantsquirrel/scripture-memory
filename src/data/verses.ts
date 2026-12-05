import { required } from '../domain/invariant'
import raw from './verses.json'

export interface VerseEntry {
  id: string
  topicKey: string
  ref: string
  refAbbr: string
  book: string
  bookAbbr: string
  chapter: number
  verses: number[]
  text: string
}

export interface CollectionInfo {
  key: string
  title: string
  short: string
  order: number
}

export interface SectionInfo {
  key: string
  collection: string
  title: string
  subtitle: string
}

export interface TopicInfo {
  key: string
  section: string
  group: string
  title: string
}

const data = raw

export const COLLECTIONS: CollectionInfo[] = [...data.collections].sort(
  (a, b) => a.order - b.order,
)
const SECTIONS: SectionInfo[] = data.sections
const TOPICS: TopicInfo[] = data.topics
/** 학습 권장 순서(5확신 → 8동행 → 60구절 → DEP242 → 180구절) 그대로 정렬되어 있다 */
export const VERSES: VerseEntry[] = data.verses

export const VERSE_BY_ID: Record<string, VerseEntry> = Object.fromEntries(
  VERSES.map((v) => [v.id, v]),
)

const TOPIC_BY_KEY: Record<string, TopicInfo> = Object.fromEntries(
  TOPICS.map((t) => [t.key, t]),
)
const SECTION_BY_KEY: Record<string, SectionInfo> = Object.fromEntries(
  SECTIONS.map((s) => [s.key, s]),
)
const COLLECTION_BY_KEY: Record<string, CollectionInfo> = Object.fromEntries(
  COLLECTIONS.map((c) => [c.key, c]),
)

export function topicOf(v: VerseEntry): TopicInfo {
  return required(TOPIC_BY_KEY[v.topicKey], `주제 ${v.topicKey} (구절 ${v.id})`)
}

export function sectionOf(v: VerseEntry): SectionInfo {
  const t = topicOf(v)
  return required(SECTION_BY_KEY[t.section], `섹션 ${t.section} (구절 ${v.id})`)
}

export function collectionOf(v: VerseEntry): CollectionInfo {
  const s = sectionOf(v)
  return required(COLLECTION_BY_KEY[s.collection], `컬렉션 ${s.collection} (구절 ${v.id})`)
}

/** 프롬프트/칩 표기용 경로: [컬렉션, 섹션?, 그룹?] (주제 제외) */
export function crumbOf(v: VerseEntry): string[] {
  const t = topicOf(v)
  const s = sectionOf(v)
  const c = collectionOf(v)
  const parts = [c.short]
  if (s.title !== c.title) parts.push(s.title)
  if (t.group) parts.push(t.group)
  return parts
}

/**
 * 암송대회 낭송 차례의 제목들: [단원?, 묶음?, 주제]. 과정 이름(최상위 제목)은 뺀다 —
 * 대회에서는 과정이 문제와 함께 주어지고 그 아래 제목들을 떠올린다. 단원 제목이
 * 과정 제목과 같으면(5확신·8동행) 단원을 생략하고, 묶음은 있을 때만 선다.
 */
export function headingsOf(v: VerseEntry): string[] {
  const t = topicOf(v)
  const s = sectionOf(v)
  const parts: string[] = []
  if (s.title !== collectionOf(v).title) parts.push(s.title)
  if (t.group) parts.push(t.group)
  parts.push(t.title)
  return parts
}

export const sectionsOf = (collectionKey: string): SectionInfo[] =>
  SECTIONS.filter((s) => s.collection === collectionKey)

export const topicsOf = (sectionKey: string): TopicInfo[] =>
  TOPICS.filter((t) => t.section === sectionKey)

export const versesOfTopic = (topicKey: string): VerseEntry[] =>
  VERSES.filter((v) => v.topicKey === topicKey)

/** 주제 안에서 이 구절의 순번. 순서 정본은 데이터 순서(= TMS 카드 팩의 고정 순서). */
export function topicOrdinalOf(v: VerseEntry): { nth: number; total: number } {
  const siblings = versesOfTopic(v.topicKey)
  return { nth: siblings.findIndex((s) => s.id === v.id) + 1, total: siblings.length }
}

/** 장절 동일성 키 (컬렉션 간 중복 구절 탐지) */
export function refKeyOf(v: VerseEntry): string {
  return `${v.bookAbbr}${v.chapter}:${v.verses.join(',')}`
}

/** refKey → 해당 장절을 공유하는 구절 id 목록 (2개 이상만) */
export const DUPLICATES: Record<string, string[]> = (() => {
  const m = new Map<string, string[]>()
  for (const v of VERSES) {
    const k = refKeyOf(v)
    const ids = m.get(k)
    if (ids) ids.push(v.id)
    else m.set(k, [v.id])
  }
  return Object.fromEntries([...m].filter(([, ids]) => ids.length >= 2))
})()

/**
 * 같은 과정 안에서 이 구절과 장절이 같은 항목들(자기 자신 포함, 데이터 순서).
 * 장절을 보고 제목을 낭송하는 카드에서는 이 자리들 어느 것을 낭송해도 정답이다.
 */
export function sameRefPlacesOf(v: VerseEntry): VerseEntry[] {
  const ids = DUPLICATES[refKeyOf(v)]
  if (!ids) return [v]
  const collection = collectionOf(v).key
  return ids
    .map((id) => required(VERSE_BY_ID[id], `구절 ${id}`))
    .filter((o) => collectionOf(o).key === collection)
}

/** 책 이름/약칭 → 약칭 (장절 입력 채점용) */
export const BOOK_ALIASES: Record<string, string> = (() => {
  const m: Record<string, string> = {}
  for (const v of VERSES) {
    m[v.book] = v.bookAbbr
    m[v.bookAbbr] = v.bookAbbr
  }
  return m
})()
