import { describe, expect, it } from 'vitest'

import {
  collectionOf,
  COLLECTIONS,
  crumbOf,
  DUPLICATES,
  headingsOf,
  refKeyOf,
  sameRefPlacesOf,
  sectionOf,
  topicOf,
  topicOrdinalOf,
  VERSE_BY_ID,
  VERSES,
} from '../src/data/verses'
import { required } from '../src/domain/invariant'

/** 테스트에서 쓰는 구절 조회 — 없는 id는 즉시 실패 (silent undefined 금지) */
const verse = (id: string) => required(VERSE_BY_ID[id], `구절 ${id}`)

describe('verses.json v2 무결성', () => {
  it('컬렉션 5개가 학습 순서대로 정렬된다', () => {
    expect(COLLECTIONS.map((c) => c.key)).toEqual(['AS', 'LV', 'TMS60', 'DEP', 'TMS180'])
    expect(required(COLLECTIONS.find((c) => c.key === 'DEP')).short).toBe('DEP242')
  })

  it('총 495구절 (5+8+60+242+180)', () => {
    expect(VERSES).toHaveLength(495)
    const count = (k: string) => VERSES.filter((v) => collectionOf(v).key === k).length
    expect(count('AS')).toBe(5)
    expect(count('LV')).toBe(8)
    expect(count('TMS60')).toBe(60)
    expect(count('DEP')).toBe(242)
    expect(count('TMS180')).toBe(180)
  })

  it('180구절: 5시리즈 × 36구절, 파트 그룹 연결', () => {
    for (const [skey, title] of [
      ['T1', '하나님을 알아감'],
      ['T2', '사랑 안에서 자라감'],
      ['T3', '믿음 안에서 자라감'],
      ['T4', '승리 안에서 행함'],
      ['T5', '그리스도를 증거함'],
    ] as const) {
      const vs = VERSES.filter((v) => topicOf(v).section === skey)
      expect(vs, skey).toHaveLength(36)
      expect(sectionOf(required(vs[0], skey)).title).toBe(title)
    }
    expect(verse('T1-1a').refAbbr).toBe('요 1:1,14')
    expect(topicOf(verse('T1-1a')).group).toBe('예수 그리스도')
    expect(verse('T5-36a').refAbbr).toBe('골 2:9-10')
  })

  it('세계비전 9주제 18구절 — 약속성취의 영광 포함 (책자 대조 완료)', () => {
    const wv = VERSES.filter((v) => topicOf(v).section === 'D8')
    expect(wv).toHaveLength(18)
    expect(verse('D8-9a').refAbbr).toBe('합 2:14')
    expect(verse('D8-9b').refAbbr).toBe('말 1:11')
    expect(topicOf(verse('D8-9a')).title).toBe('약속성취의 영광')
  })

  it('id는 유일하고 모든 구절이 계층에 연결된다', () => {
    expect(new Set(VERSES.map((v) => v.id)).size).toBe(VERSES.length)
    for (const v of VERSES) {
      expect(topicOf(v), v.id).toBeDefined()
      expect(sectionOf(v), v.id).toBeDefined()
      expect(collectionOf(v), v.id).toBeDefined()
      expect(v.text.length).toBeGreaterThan(9)
    }
  })

  it('기존 60구절 id와 본문이 보존된다 (사용자 데이터 호환)', () => {
    expect(verse('A1a').text.startsWith('그런즉 누구든지')).toBe(true)
    expect(verse('E6b').refAbbr).toBe('마 5:16')
  })

  it('VERSES 순서가 5확신 → 8동행 → 60구절 → DEP → 180구절', () => {
    const orders = VERSES.map((v) => collectionOf(v).order)
    expect([...orders].sort((a, b) => a - b)).toEqual(orders)
  })

  it('컬렉션 간 중복 구절을 탐지한다 (60구절 ↔ DEP)', () => {
    const dupIds = Object.values(DUPLICATES).flat()
    expect(dupIds).toContain('B5b') // 계 3:20은 DEP 다리예화에도 있음
    expect(Object.keys(DUPLICATES).length).toBeGreaterThan(10)
  })

  it('topicOrdinalOf가 주제 안 순번을 데이터 순서대로 매긴다', () => {
    // B5 "그리스도를 모셔야 함": 요 1:12 → 계 3:20 (카드 팩 고정 순서)
    expect(topicOrdinalOf(verse('B5a'))).toEqual({ nth: 1, total: 2 })
    expect(topicOrdinalOf(verse('B5b'))).toEqual({ nth: 2, total: 2 })
    // 1구절 주제는 total 1
    expect(topicOrdinalOf(verse('AS1a')).total).toBe(1)
    // 모든 구절의 순번이 주제 안에서 유일하고 1..total 범위다
    for (const v of VERSES) {
      const { nth, total } = topicOrdinalOf(v)
      expect(nth, v.id).toBeGreaterThanOrEqual(1)
      expect(nth, v.id).toBeLessThanOrEqual(total)
    }
  })

  it('crumbOf가 컬렉션·섹션·그룹 경로를 만든다', () => {
    expect(crumbOf(verse('A1a'))).toEqual(['60구절', '새로운 삶'])
    expect(crumbOf(verse('AS1a'))).toEqual(['5확신'])
    const depBridge = required(
      VERSES.find((v) => collectionOf(v).key === 'DEP' && topicOf(v).group === '다리예화'),
      'DEP 다리예화 구절',
    )
    expect(crumbOf(depBridge)).toEqual(['DEP242', '증거', '다리예화'])
    expect(crumbOf(verse('T1-1a'))).toEqual(['180구절', '하나님을 알아감', '예수 그리스도'])
  })

  it('headingsOf는 과정 이름 없이 단원 › 묶음 › 주제 차례를 만든다 (다섯 과정)', () => {
    // 5확신·8동행: 단원 제목이 과정 제목과 같아 주제만
    expect(headingsOf(verse('AS1a'))).toEqual(['구원의 확신'])
    expect(headingsOf(verse('LV1a'))).toEqual(['그리스도 안의 생활'])
    // 60구절: 단원 › 주제 (묶음 없음)
    expect(headingsOf(verse('A1a'))).toEqual(['새로운 삶', '중심되신 그리스도'])
    // DEP: 묶음은 있을 때만
    expect(headingsOf(verse('D1-1a'))).toEqual(['구원의 확신', '확신할 수 있음'])
    expect(headingsOf(verse('D2-1a'))).toEqual([
      '경건의 시간',
      'QT 왜 가져야 하는가',
      '하나님이 교제를 원하심',
    ])
    // 180구절: 단원 › 묶음 › 주제
    expect(headingsOf(verse('T1-1a'))).toEqual([
      '하나님을 알아감',
      '예수 그리스도',
      '예수님의 신성',
    ])
    // 어느 구절에서도 과정 이름(약칭·전체)이 끼지 않고, 주제로 끝난다
    for (const v of VERSES) {
      const h = headingsOf(v)
      const c = collectionOf(v)
      expect(h, v.id).not.toContain(c.short)
      expect(h, v.id).not.toContain(c.title)
      expect(h.at(-1), v.id).toBe(topicOf(v).title)
    }
  })

  it('sameRefPlacesOf는 같은 과정 안 중복 장절 13개를 데이터 순서로 모은다', () => {
    const expected: Record<string, string[]> = {
      '요일 1:9': ['D4-31a', 'D5-26a'],
      '행 1:8': ['D6-1a', 'D8-2b'],
      '고후 13:5': ['D1-1a', 'D6-23a'],
      '벧전 1:23': ['D1-9a', 'D3-6a'],
      '단 6:10': ['D2-14a', 'D4-23a'],
      '히 4:12': ['D3-11b', 'D6-17a'],
      '행 17:11': ['D3-12a', 'D3-19a'],
      '딤전 2:1-2': ['D4-4a', 'D4-29a'],
      '요일 1:3': ['D5-2a', 'D6-10a'],
      '딤후 2:22': ['D5-7a', 'D7-20a'],
      '롬 10:9-10': ['D6-21a', 'D6-50a'],
      '대하 16:9상': ['D7-13a', 'D8-8b'],
      '벧전 1:18-19': ['T1-5b', 'T5-25a'],
    }
    // 같은 과정 안에서 자리가 둘 이상인 장절을 전수로 모은다
    const found: Record<string, string[]> = {}
    for (const v of VERSES) {
      const places = sameRefPlacesOf(v)
      expect(
        places.map((p) => p.id),
        v.id,
      ).toContain(v.id)
      if (places.length > 1) found[v.refAbbr] = places.map((p) => p.id)
    }
    expect(found).toEqual(expected)
    // 자리마다 같은 답을 돌려준다(어느 쪽에서 물어도 같은 목록)
    for (const ids of Object.values(expected)) {
      for (const id of ids) expect(sameRefPlacesOf(verse(id)).map((p) => p.id)).toEqual(ids)
    }
    // 과정을 건너는 중복은 섞지 않는다 — 이 장절은 다른 과정에도 있지만 DEP 안에서는 한 자리
    const crossOnly = required(
      VERSES.find(
        (v) => (DUPLICATES[refKeyOf(v)]?.length ?? 0) > 1 && sameRefPlacesOf(v).length === 1,
      ),
      '과정을 건너는 중복 장절',
    )
    expect(sameRefPlacesOf(crossOnly)).toEqual([crossOnly])
  })
})
