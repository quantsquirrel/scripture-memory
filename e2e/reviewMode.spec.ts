import { expect, type Page, test } from '@playwright/test'

/**
 * 복습 방식은 카드 상태와 그 카드의 복습 기록으로 정해진다(domain/policy.ts).
 * 브라우저 IndexedDB에 남은 기록의 감사 빚이 복습 화면에 타이핑 감사로 나오고,
 * 화면에 보인 방식이 그대로 증거에 남는지 본다.
 */
const BASE = '/scripture-memory/'
const DAY = 86_400_000

interface SeedReview {
  daysAgo: number
  mode: 'firstLetter' | 'recite' | 'typing'
  rating: 1 | 3
}

/** 간격 복습(Review) 상태이고 어제 due가 된 카드 한 장과 그 기록을 심는다. reps는 기록 수 */
async function seed(
  page: Page,
  reviews: SeedReview[],
  verseId = 'AS1a',
  direction: 'topic' | 'ref' | 'text' = 'topic',
): Promise<void> {
  await page.goto(BASE)
  await expect(page.getByRole('heading', { name: '오늘의 복습' })).toBeVisible()
  await page.evaluate(
    async ({ day, verseId, direction, reviews }) => {
      const key = `${verseId}:${direction}`
      const db = await new Promise<IDBDatabase>((ok, no) => {
        const r = indexedDB.open('tms-krv')
        r.onsuccess = () => {
          ok(r.result)
        }
        r.onerror = () => {
          no(r.error ?? new Error('open'))
        }
      })
      const now = Date.now()
      const tx = db.transaction(['cards', 'learning', 'reviews'], 'readwrite')
      tx.objectStore('cards').put({
        key,
        verseId,
        direction,
        card: {
          due: new Date(now - day).toISOString(),
          stability: 10,
          difficulty: 5,
          elapsed_days: 10,
          scheduled_days: 10,
          reps: reviews.length,
          lapses: 0,
          learning_steps: 0,
          state: 2,
          last_review: new Date(now - 11 * day).toISOString(),
        },
      })
      tx.objectStore('learning').put({
        verseId,
        step: 'graduated',
        updatedAt: new Date(now - 90 * day).toISOString(),
      })
      for (const r of reviews) {
        tx.objectStore('reviews').add({
          cardKey: key,
          verseId,
          direction,
          ts: new Date(now - r.daysAgo * day).toISOString(),
          mode: r.mode,
          rating: r.rating,
          accuracy: r.mode === 'typing' ? (r.rating === 1 ? 0.2 : 1) : null,
          peeks: r.mode === 'firstLetter' ? 0 : null,
        })
      }
      await new Promise((ok, no) => {
        tx.oncomplete = ok
        tx.onerror = () => {
          no(tx.error ?? new Error('tx'))
        }
      })
      db.close()
    },
    { day: DAY, verseId, direction, reviews },
  )
}

/** 기록된 방식들 (시각 순) */
async function storedModes(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok) => {
      const r = indexedDB.open('tms-krv')
      r.onsuccess = () => {
        ok(r.result)
      }
    })
    const q = db.transaction('reviews').objectStore('reviews').getAll()
    const rows = await new Promise<{ ts: string; mode: string }[]>((ok) => {
      q.onsuccess = () => {
        ok(q.result as { ts: string; mode: string }[])
      }
    })
    db.close()
    return rows.sort((a, b) => (a.ts < b.ts ? -1 : 1)).map((r) => r.mode)
  })
}

/** 새 카드 → 학습 → 간격 복습 두 번까지 — 그 뒤 reps 4는 5회 감사 차례다 */
const CLIMB: SeedReview[] = [
  { daysAgo: 60, mode: 'firstLetter', rating: 3 },
  { daysAgo: 59.99, mode: 'firstLetter', rating: 3 },
  { daysAgo: 57, mode: 'recite', rating: 3 },
]

test.describe('복습 방식 — 카드 상태와 기록', () => {
  test('간격 복습에서 다시를 받은 카드는 재도전을 거쳐도 다음 간격 복습이 타이핑 감사다', async ({
    page,
  }) => {
    // reps 3 낭송 '다시' → 재학습 첫글자 통과 → reps 5 (5회 차례 아님)
    await seed(page, [
      ...CLIMB,
      { daysAgo: 30, mode: 'recite', rating: 1 },
      { daysAgo: 29.99, mode: 'firstLetter', rating: 3 },
    ])
    await page.goto(`${BASE}#/review`)
    await expect(page.locator('.mode-tag')).toHaveText('타이핑 감사')

    const text = (await page.locator('.stt-context').textContent()) ?? ''
    await page.locator('#review-typing').fill(text)
    await page.getByRole('button', { name: '채점' }).click()
    await page.locator('button.rate-3').click()
    await expect(page.getByRole('heading', { name: '복습 완료!' })).toBeVisible()
    // 화면에 보인 방식이 그대로 증거에 남았다
    expect((await storedModes(page)).at(-1)).toBe('typing')
  })

  test('빚을 타이핑 감사 통과로 갚은 뒤로는 낭송으로 돌아간다', async ({ page }) => {
    // reps 3 낭송 '다시'(빚) → 첫글자 재도전 → reps 5 빚 감사 통과 → reps 6은 낭송 차례
    await seed(page, [
      ...CLIMB,
      { daysAgo: 30, mode: 'recite', rating: 1 },
      { daysAgo: 29.99, mode: 'firstLetter', rating: 3 },
      { daysAgo: 11, mode: 'typing', rating: 3 },
    ])
    await page.goto(`${BASE}#/review`)
    await expect(page.locator('.mode-tag')).toHaveText('소리 내어 낭송')
  })
})

/**
 * 장절 카드는 암송대회 방식이다: 장절과 과정 이름만 주어지고, 그 아래 제목들(단원 › 묶음 › 주제)과
 * 말씀이 낭송 거리다. 제목은 정답을 열기 전에는 화면에도 접근성 트리에도 없어야 한다.
 */
const REF_CASES = [
  { id: 'AS1a', course: '5확신', headings: ['구원의 확신'] },
  { id: 'LV1a', course: '8동행', headings: ['그리스도 안의 생활'] },
  { id: 'A1a', course: '60구절', headings: ['새로운 삶', '중심되신 그리스도'] },
  {
    id: 'D2-1a',
    course: 'DEP242',
    headings: ['경건의 시간', 'QT 왜 가져야 하는가', '하나님이 교제를 원하심'],
  },
  {
    id: 'T1-1a',
    course: '180구절',
    headings: ['하나님을 알아감', '예수 그리스도', '예수님의 신성'],
  },
]

test.describe('장절 카드 — 과정 이름을 주고 하위 제목을 묻는다', () => {
  for (const c of REF_CASES) {
    test(`${c.course}(${c.id}): 문제 머리줄에 과정 이름, 정답 전에는 제목이 어디에도 없고, 정답은 단원 › 묶음 › 주제 → 장절 → 말씀 → 장절`, async ({
      page,
    }) => {
      await seed(page, [], c.id, 'ref')
      await page.goto(`${BASE}#/review`)
      await page.reload()
      await expect(page.locator('.card-head')).toHaveText(`소리 내어 낭송${c.course}`)
      // 숨은 글자(textContent)와 접근성 트리 둘 다 — 제목은 아직 열리지 않았다
      const main = page.locator('main')
      const tree = await main.ariaSnapshot()
      for (const h of c.headings) {
        await expect(main, h).not.toContainText(h)
        expect(tree, h).not.toContain(h)
      }
      // 물음은 제목 이름이 아니라 낭송할 제목의 단수만 말한다
      const names = ['주제', '단원·주제', '단원·묶음·주제'][c.headings.length - 1] ?? ''
      await expect(page.locator('.prompt-ask')).toHaveText(
        `이 장절의 ${names}와 말씀을 낭송하세요`,
      )
      // 정답을 열면 과정 이름 없이 단원 › 묶음 › 주제 → 장절 → 말씀 → 장절
      await page.getByRole('button', { name: '정답 보기' }).click()
      const answer = page.locator('.answer')
      await expect(answer.locator('.answer-topic')).toHaveText(c.headings.join(' › '))
      await expect(answer).not.toContainText(c.course)
      const order = await answer
        .locator(':scope > *')
        .evaluateAll((els: Element[]) => els.map((e) => e.getAttribute('class') ?? ''))
      expect(order).toEqual([
        'answer-topic',
        'answer-ref',
        'verse',
        'answer-ref answer-ref-end',
      ])
    })
  }

  test('타이핑 감사로 나온 장절 카드도 채점 전에는 제목이 없고, 채점 뒤 정답에 선다', async ({
    page,
  }) => {
    // reps 4 → 5회 감사 차례
    await seed(page, [...CLIMB, { daysAgo: 20, mode: 'recite', rating: 3 }], 'D2-1a', 'ref')
    await page.goto(`${BASE}#/review`)
    await page.reload()
    await expect(page.locator('.card-head')).toHaveText('타이핑 감사DEP242')
    const headings = ['경건의 시간', 'QT 왜 가져야 하는가', '하나님이 교제를 원하심']
    const main = page.locator('main')
    const tree = await main.ariaSnapshot()
    for (const h of headings) {
      await expect(main, h).not.toContainText(h)
      expect(tree, h).not.toContain(h)
    }
    const text = (await page.locator('.stt-context').textContent()) ?? ''
    await page.locator('#review-typing').fill(text)
    await page.getByRole('button', { name: '채점' }).click()
    await expect(page.locator('.answer-topic')).toHaveText(headings.join(' › '))
  })
})

/**
 * 같은 과정 안에 같은 장절이 여러 자리에 있으면 어느 자리를 낭송해도 정답이다 — 어느 자리의
 * 카드로 물어도 물음이 같고, 정답은 모든 자리의 제목을 데이터 순서로 '또는'으로 잇는다.
 * 자리들의 제목 단수가 다르면(고후 13:5) 물음은 '제목'이라고만 한다.
 */
const DUP_CASES = [
  {
    name: 'DEP 요일 1:9, 둘째 자리 카드',
    id: 'D5-26a',
    course: 'DEP242',
    ask: '이 장절의 단원·묶음·주제와 말씀을 낭송하세요',
    places: [
      ['기도', '기도의 손 예화', '자백'],
      ['교제', '교제에서의 문제해결', '하나님과의 관계'],
    ],
  },
  ...['D1-1a', 'D6-23a'].map((id) => ({
    name: `DEP 고후 13:5(단수가 다른 두 자리), ${id} 카드`,
    id,
    course: 'DEP242',
    ask: '이 장절의 제목과 말씀을 낭송하세요',
    places: [
      ['구원의 확신', '확신할 수 있음'],
      ['증거', '어떻게 전도 해야 하나', '구원을 확증토록 할 것'],
    ],
  })),
  {
    name: '180구절 벧전 1:18-19, 둘째 자리 카드',
    id: 'T5-25a',
    course: '180구절',
    ask: '이 장절의 단원·묶음·주제와 말씀을 낭송하세요',
    places: [
      ['하나님을 알아감', '예수 그리스도', '구속자이신 예수님'],
      ['그리스도를 증거함', '그리스도 안에 있는 신자의 위치', '구속 받음'],
    ],
  },
]

test.describe('장절 카드 — 같은 과정 중복 장절은 어느 자리든 정답', () => {
  for (const c of DUP_CASES) {
    test(`${c.name}: 물음이 같고, 정답 전에는 어느 자리의 제목도 없고, 정답은 모든 자리를 데이터 순서로`, async ({
      page,
    }) => {
      await seed(page, [], c.id, 'ref')
      await page.goto(`${BASE}#/review`)
      await page.reload()
      await expect(page.locator('.card-head')).toHaveText(`소리 내어 낭송${c.course}`)
      await expect(page.locator('.prompt-ask')).toHaveText(c.ask)
      const main = page.locator('main')
      const tree = await main.ariaSnapshot()
      for (const h of c.places.flat()) {
        await expect(main, h).not.toContainText(h)
        expect(tree, h).not.toContain(h)
      }
      await page.getByRole('button', { name: '정답 보기' }).click()
      await expect(page.locator('.answer-places > *')).toHaveText(
        c.places.flatMap((p, i) => (i === 0 ? [p.join(' › ')] : ['또는', p.join(' › ')])),
      )
    })
  }
})

test.describe('본문 카드 — 정답의 제목 줄은 과정 이름부터', () => {
  for (const c of REF_CASES) {
    test(`${c.course}(${c.id}): 과정 › 단원 › 묶음 › 주제`, async ({ page }) => {
      await seed(page, [], c.id, 'text')
      await page.goto(`${BASE}#/review`)
      await page.reload()
      // 정오와 무관하게 정답이 열린다 — 여기서는 제목 줄만 본다
      await page.getByLabel('장절을 입력하세요').fill('창 1:1')
      await page.getByRole('button', { name: '확인' }).click()
      await expect(page.locator('.answer-topic')).toHaveText(
        [c.course, ...c.headings].join(' › '),
      )
    })
  }
})
