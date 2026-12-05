import { Fragment } from 'react'

import { Crumb } from '../../components/Crumb'
import {
  collectionOf,
  headingsOf,
  sameRefPlacesOf,
  topicOf,
  topicOrdinalOf,
  type VerseEntry,
} from '../../data/verses'
import type { Direction, StoredCard } from '../../domain/card'
import { required } from '../../domain/invariant'

/** 카드 윗단의 물음 — 무엇을 묻는지는 카드의 방향(direction)만으로 정해진다 */
export function Prompt({ direction, verse }: { direction: Direction; verse: VerseEntry }) {
  if (direction === 'topic') {
    const { nth, total } = topicOrdinalOf(verse)
    return (
      <div className="prompt">
        <h2 className="prompt-main">
          {topicOf(verse).title}
          {total > 1 && (
            <span className="prompt-ord">
              {nth}/{total}
            </span>
          )}
        </h2>
        <p className="prompt-ask">
          {total > 1
            ? `이 주제 ${total}구절 중 ${ordinalKo(nth)} 구절의 장절과 말씀을 낭송하세요`
            : '이 주제의 장절과 말씀을 낭송하세요'}
        </p>
      </div>
    )
  }
  if (direction === 'ref') {
    return (
      <div className="prompt">
        <h2 className="prompt-main">{verse.ref}</h2>
        <p className="prompt-ask">{refAsk(verse)}</p>
      </div>
    )
  }
  return (
    <div className="prompt">
      <p className="verse">{verse.text}</p>
      <p className="prompt-ask">이 말씀의 장절은?</p>
    </div>
  )
}

function ordinalKo(n: number): string {
  return ['첫째', '둘째', '셋째', '넷째'][n - 1] ?? `${n}번째`
}

const HEADING_NAMES = ['주제', '단원·주제', '단원·묶음·주제'] as const

/**
 * 장절 카드의 물음 — 제목 이름이 아니라 낭송할 제목이 몇 단인지만 말한다. 5확신·8동행은
 * 주제, 60구절·DEP(묶음 없음)은 단원·주제, DEP·180구절은 단원·묶음·주제.
 * 같은 과정 안에 같은 장절이 여러 자리에 있으면 어느 자리를 낭송해도 정답이라, 자리들의
 * 단수가 다르면(예: 고후 13:5의 두 자리) 한 자리의 단수로 다른 자리를 오도하지 않게 '제목'이라고만 한다.
 * 그래서 같은 장절의 카드는 어느 자리의 카드든 같은 물음을 낸다.
 */
export function refAsk(verse: VerseEntry): string {
  const counts = new Set(sameRefPlacesOf(verse).map((p) => headingsOf(p).length))
  if (counts.size > 1) return '이 장절의 제목과 말씀을 낭송하세요'
  const n = headingsOf(verse).length
  const names = required(HEADING_NAMES[n - 1], `제목 단수 ${String(n)} (구절 ${verse.id})`)
  return `이 장절의 ${names}와 말씀을 낭송하세요`
}

/**
 * 제목 줄 — 낭송 차례(단원 › 묶음 › 주제)대로 서고 주제가 굵게 끝난다.
 * 본문을 묻는 카드는 물음에 과정이 없었으므로 과정 이름을 맨 앞에 세운다.
 */
function HeadingLine({
  verse,
  withCollection,
}: {
  verse: VerseEntry
  withCollection: boolean
}) {
  const headings = headingsOf(verse)
  const path = withCollection
    ? [collectionOf(verse).short, ...headings.slice(0, -1)]
    : headings.slice(0, -1)
  return (
    <p className="answer-topic">
      {path.length > 0 && (
        <>
          <Crumb parts={path} />
          {'\u00a0'}
          <span className="crumb-sep" aria-hidden="true">
            ›
          </span>{' '}
        </>
      )}
      <span className="answer-title">{topicOf(verse).title}</span>
    </p>
  )
}

/**
 * 장절 카드의 제목 — 같은 과정 안에 같은 장절이 여러 자리에 있으면 모든 자리를 데이터
 * 순서로 세우고 '또는'으로 잇는다: 어느 자리를 낭송해도 정답이다.
 */
function RefHeadings({ verse }: { verse: VerseEntry }) {
  const places = sameRefPlacesOf(verse)
  if (places.length === 1) return <HeadingLine verse={verse} withCollection={false} />
  return (
    <div className="answer-places">
      {places.map((p, i) => (
        <Fragment key={p.id}>
          {i > 0 && <p className="answer-or">또는</p>}
          <HeadingLine verse={p} withCollection={false} />
        </Fragment>
      ))}
    </div>
  )
}

/**
 * 정답 — 낭송의 틀. 암송대회 낭송 차례(단원 › 묶음 › 주제 → 장절 → 말씀 → 장절)대로
 * 서고, 닫는 장절은 오른쪽 끝에 놓인다. 과정 이름은 장절 카드의 물음에 이미 있어 빠진다. 말씀을 묻는 카드는 장절이 곧 답이라 장절이 제목이 된다.
 */
export function Answer({ sc, verse }: { sc: StoredCard; verse: VerseEntry }) {
  if (sc.direction === 'text') {
    return (
      <div className="answer">
        <h3 className="answer-head">{verse.ref}</h3>
        <HeadingLine verse={verse} withCollection />
      </div>
    )
  }
  return (
    <div className="answer">
      {sc.direction === 'ref' && <RefHeadings verse={verse} />}
      <p className="answer-ref">{verse.ref}</p>
      <p className="verse">{verse.text}</p>
      <p className="answer-ref answer-ref-end">{verse.ref}</p>
    </div>
  )
}
