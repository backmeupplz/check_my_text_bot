// node --test dist/helpers/promo.test.js (CI): prime-radiant's go/promo.test.ts, with bun's expect
// rebuilt on node:assert below (only the matchers the test uses)
import { test } from 'node:test'
import * as assert from 'node:assert/strict'

const matchers = (v: any, not = false) => {
  const check = (ok: boolean, what: string) => assert.ok(not ? !ok : ok, `expected ${JSON.stringify(v)} ${not ? 'not ' : ''}${what}`)
  const equal = (b: any) => {
    try {
      assert.deepStrictEqual(v, b)
      return true
    } catch {
      return false
    }
  }
  // a subset of the fields, recursively (bun's toMatchObject)
  const like = (a: any, b: any): boolean =>
    b && typeof b === 'object'
      ? !!a &&
        typeof a === 'object' &&
        Array.isArray(a) === Array.isArray(b) &&
        (!Array.isArray(b) || a.length === b.length) &&
        Object.keys(b).every((k) => like(a[k], b[k]))
      : Object.is(a, b)
  return {
    toBe: (b: any) => check(Object.is(v, b), `to be ${JSON.stringify(b)}`),
    toEqual: (b: any) => check(equal(b), `to equal ${JSON.stringify(b)}`),
    toMatchObject: (b: any) => check(like(v, b), `to match ${JSON.stringify(b)}`),
    toBeNull: () => check(v === null, 'to be null'),
    toBeUndefined: () => check(v === undefined, 'to be undefined'),
    toBeDefined: () => check(v !== undefined, 'to be defined'),
    toBeGreaterThan: (b: number) => check(v > b, `to be > ${b}`),
    toBeCloseTo: (b: number, digits = 2) => check(Math.abs(v - b) < 10 ** -digits / 2, `to be close to ${b}`),
    toContain: (b: any) => check(v.includes(b), `to contain ${JSON.stringify(b)}`),
    toHaveLength: (n: number) => check(v.length === n, `to have length ${n}`),
  }
}
const expect = (v: any) => ({ ...matchers(v), not: matchers(v, true) })
import {
  arm,
  type Config,
  decide,
  decideGroup,
  groupArm,
  groupKey,
  html,
  keyboard,
  markdown,
  memoryStore,
  promos,
  startPayload,
  topical,
  unitOf,
} from './promo'

const BOT = 'banofbot'
const cfg = (over: Partial<Config['campaigns'][0]> = {}, enabled = true): Config => ({
  base: 'https://lumen.borodutch.com/go',
  bots: { [BOT]: { enabled, code: 'ban' } },
  campaigns: [
    {
      id: 'p1',
      bot: BOT,
      status: 'running',
      target: 'https://t.me/voicybot',
      chats: ['private'],
      cap_days: 7,
      langs: ['en', 'ru'],
      text: { en: 'Voice to text', ru: 'Голос в текст' },
      variants: [
        { id: 'a', share: 0.1, format: 'caption' },
        { id: 'b', share: 0.1, format: 'button', text: { en: 'Btn', ru: 'Кн' } },
      ],
      ...over,
    },
  ],
})
const users = Array.from({ length: 20_000 }, (_, i) => 1000 + i)
const inArm = (id: string | undefined) => users.find((u) => arm(cfg().campaigns[0]!, u)?.id === id)!

test('arms are fixed per user and keep a holdout', () => {
  const n: Record<string, number> = { a: 0, b: 0, holdout: 0 }
  for (const u of users) n[arm(cfg().campaigns[0]!, u)?.id ?? 'holdout']!++
  expect(n.a! / users.length).toBeCloseTo(0.1, 1)
  expect(n.holdout! / users.length).toBeCloseTo(0.8, 1)
})

test('decide: links, languages, chats, caps, switches', () => {
  const a = decide(cfg(), BOT, 's', inArm('a'), 'private', 'en-GB', undefined)!
  expect(a.promo).toEqual({ text: 'Voice to text', url: 'https://t.me/voicybot?start=p1-a-ban', format: 'caption' })
  expect(decide(cfg(), BOT, 's', inArm('b'), 'private', 'ru', undefined)!.promo!.text).toBe('Кн')
  const web = decide(cfg({ target: 'https://todorant.com' }), BOT, 's', inArm('a'), 'private', 'en', undefined)!
  expect(web.promo!.url).toBe(`https://lumen.borodutch.com/go/p1/a?u=${web.unit}`)
  expect(decide(cfg(), BOT, 's', inArm(undefined), 'private', 'en', undefined)).toMatchObject({ arm: 'holdout' })
  expect(decide(cfg(), BOT, 's', inArm('a'), 'group', 'en', undefined)).toBeNull()
  expect(decide(cfg(), BOT, 's', inArm('a'), 'private', 'de', undefined)).toBeNull()
  expect(decide(cfg({}, false), BOT, 's', inArm('a'), 'private', 'en', undefined)).toBeNull()
  expect(decide(cfg({ status: 'paused' }), BOT, 's', inArm('a'), 'private', 'en', undefined)).toBeNull()
  expect(decide(cfg({ bot: 'voicy' }), BOT, 's', inArm('a'), 'private', 'en', undefined)).toBeNull()
  expect(decide(cfg(), BOT, '', inArm('a'), 'private', 'en', undefined)).toBeNull()
  const now = Date.now()
  expect(decide(cfg(), BOT, 's', inArm('a'), 'private', 'en', now - 6 * 86400_000, now)!.promo).toBeUndefined()
  expect(decide(cfg(), BOT, 's', inArm('a'), 'private', 'en', now - 8 * 86400_000, now)!.promo).toBeDefined()
})

test('rendering', () => {
  const p = { text: 'A & <b>', url: 'https://t.me/x?start=a"b', format: 'caption' as const }
  expect(html(p)).toBe('\n\n<a href="https://t.me/x?start=a&quot;b">A &amp; &lt;b&gt;</a>')
  expect(markdown({ ...p, text: 'Hi [x]_' })).toBe('\n\n[Hi x](https://t.me/x?start=a"b)')
  expect(html(undefined) + markdown({ ...p, format: 'button' })).toBe('')
  const k = keyboard({ ...p, format: 'button' }, { inline_keyboard: [[{ text: 'x', callback_data: 'y' }]] })!
  expect(k.inline_keyboard).toHaveLength(2)
  expect(keyboard(p, undefined)).toBeUndefined()
  expect(startPayload('/start p1-a-vdb')).toBe('p1-a-vdb')
  expect(startPayload('/start@banofbot  xp1-b-vdb ')).toBe('xp1-b-vdb')
})

test('hook: salt from /go/salt, cap kept in the store, events batched', async () => {
  const sent: { url: string; body?: string }[] = []
  const real = globalThis.fetch
  globalThis.fetch = (async (url: string, init?: { body?: string }) => {
    sent.push({ url, body: init?.body })
    if (url.includes('/salt?bot=banofbot')) return new Response(JSON.stringify({ salt: 'S' }))
    if (url.endsWith('campaigns.json')) return new Response(JSON.stringify(cfg()))
    return new Response('{"stored": 1}')
  }) as typeof fetch
  try {
    const store = memoryStore()
    const h = promos(BOT, store, { PROMO_TOKEN: 't' })
    expect(await h.decide(inArm('a'), 'private', 'en')).toBeNull() // no config yet
    await h.refresh()
    const d = await h.decide(inArm('a'), 'private', 'en')
    expect(d!.promo).toBeDefined()
    expect(d!.unit).toBe(unitOf('S', 'p1', inArm('a')))
    await h.record(d)
    expect((await h.decide(inArm('a'), 'private', 'en'))!.promo).toBeUndefined() // capped
    const ho = await h.decide(inArm(undefined), 'private', 'en')
    await h.record(ho)
    await h.record(ho) // seen once a day
    h.blocked(inArm(undefined))
    await h.arrived(77, 'xp1-a-vdb', true)
    await h.used(77)
    await h.used(77) // once a day
    await h.arrived(78, 'not a payload', true)
    await h.flush()
    const ev = JSON.parse(sent.at(-1)!.body!).events.map((e: { v: string; k: string }) => `${e.v}:${e.k}`)
    expect(ev).toEqual(['a:seen', 'a:shown', 'holdout:seen', 'holdout:blocked', 'a:start', 'a:new', 'a:use'])
    expect(sent.filter((s) => s.url.includes('/salt'))).toHaveLength(1)
    // off without a token, or with PROMO=off
    expect(await promos(BOT, store, {}).decide(1, 'private', 'en')).toBeNull()
  } finally {
    globalThis.fetch = real
  }
})

// ---- groups (approvals.md, 2026-11-06) ----

const TOPICS = { en: ['download', 'youtu.be', 'tiktok.com', 'save the video'], ru: ['скача', 'видос'] }
const gcfg = (over: Partial<Config['campaigns'][0]> = {}): Config => {
  const c = cfg({
    id: 'gp1',
    chats: ['group'],
    target: 'https://t.me/videodownloadbot',
    variants: [{ id: 'a', share: 0.25, format: 'button', text: { en: 'Videos', ru: 'Видео' } }],
    topics: TOPICS,
    ...over,
  })
  return c
}
// The go service's POST /go/group (go/go.py): one claim per group hash per 7 days, whichever bot
const capServer = () => {
  const claims = new Map<string, number>()
  const bodies: string[] = []
  return {
    claims,
    bodies,
    handle(body: string) {
      bodies.push(body)
      const { g, k, at } = JSON.parse(body) as { g: string; k: string; at?: number }
      const now = Date.now()
      const held = claims.get(g)
      if (k === 'release') {
        if (held === at) claims.delete(g)
        return new Response('{"ok": true}')
      }
      if (held !== undefined && now - held < 7 * 86400_000) return new Response(JSON.stringify({ ok: false, at: held }))
      claims.set(g, now)
      return new Response(JSON.stringify({ ok: true, at: now }))
    },
  }
}
const groups = Array.from({ length: 4000 }, (_, i) => -1001000000000 - i)
const gIn = (id: string | undefined, salt = 's') => groups.find((g) => groupArm(gcfg().campaigns[0]!, salt, g)?.id === id)!

test('topical: word starts, case, ё, links, any language; nothing inside words', () => {
  expect(topical('Can someone DOWNLOADING this?', TOPICS)).toBe(true)
  expect(topical('look https://youtu.be/xyz', TOPICS)).toBe(true)
  expect(topical('Скачайте это', TOPICS)).toBe(true)
  expect(topical('классный ВИДОС', TOPICS)).toBe(true)
  expect(topical('how to save the video here', TOPICS)).toBe(true)
  expect(topical('predownload', TOPICS)).toBe(false) // not at a word start
  expect(topical('just talking', TOPICS)).toBe(false)
  expect(topical('', TOPICS) || topical('download', undefined) || topical(undefined, TOPICS)).toBe(false)
  expect(topical('ещё скачаю', { ru: ['ещё'] })).toBe(true)
})

test('decideGroup: topics, the group arm, the 7-day cap, buttons only', () => {
  const a = gIn('a')
  const d = decideGroup(gcfg(), BOT, 's', a, 'en', 'please download it', undefined)!
  expect(d).toEqual({
    campaign: 'gp1',
    arm: 'a',
    unit: unitOf('s', 'gp1', a),
    promo: { text: 'Videos', url: 'https://t.me/videodownloadbot?start=gp1-a-ban', format: 'button' },
  })
  expect(decideGroup(gcfg(), BOT, 's', a, 'en', 'hello there', undefined)).toBeNull() // off topic
  expect(decideGroup(gcfg(), BOT, 's', gIn(undefined), 'en', 'download', undefined)).toMatchObject({ arm: 'holdout' })
  expect(decideGroup(gcfg(), BOT, 's', a, 'de', 'download', undefined)).toBeNull()
  expect(decideGroup(gcfg({ status: 'paused' }), BOT, 's', a, 'en', 'download', undefined)).toBeNull()
  expect(decideGroup(gcfg({ chats: ['private'] }), BOT, 's', a, 'en', 'download', undefined)).toBeNull()
  expect(decideGroup(gcfg({ topics: undefined }), BOT, 's', a, 'en', 'download', undefined)).toBeNull()
  const caption = gcfg({ variants: [{ id: 'a', share: 0.25, format: 'caption' }] })
  expect(decideGroup(caption, BOT, 's', a, 'en', 'download', undefined)).toBeNull()
  const now = Date.now()
  expect(decideGroup(gcfg({ cap_days: 1 }), BOT, 's', a, 'en', 'download', now - 6 * 86400_000, now)!.promo).toBeUndefined()
  expect(decideGroup(gcfg({ cap_days: 1 }), BOT, 's', a, 'en', 'download', now - 8 * 86400_000, now)!.promo).toBeDefined()
  // the private path never serves groups, the group arm depends on the salt
  expect(decide(gcfg(), BOT, 's', 1, 'group', 'en', undefined)).toBeNull()
  expect(decide(gcfg(), BOT, 's', 1, 'supergroup', 'en', undefined)).toBeNull()
  const n = { a: 0, holdout: 0 }
  for (const g of groups) n[(groupArm(gcfg().campaigns[0]!, 's', g)?.id ?? 'holdout') as 'a']++
  expect(n.a / groups.length).toBeCloseTo(0.25, 1)
  expect(groups.some((g) => groupArm(gcfg().campaigns[0]!, 's', g)?.id !== groupArm(gcfg().campaigns[0]!, 'other', g)?.id)).toBe(true)
})

test('hook in groups: cap per group, /promos off, removed and optout events, no text anywhere', async () => {
  const sent: { url: string; body?: string }[] = []
  const real = globalThis.fetch
  const capped = capServer()
  globalThis.fetch = (async (url: string, init?: { body?: string }) => {
    sent.push({ url, body: init?.body })
    if (url.includes('/salt?bot=banofbot')) return new Response(JSON.stringify({ salt: 'S' }))
    if (url.endsWith('campaigns.json')) return new Response(JSON.stringify(gcfg()))
    if (url.endsWith('/go/group')) return capped.handle(init!.body!)
    return new Response('{"stored": 1}')
  }) as typeof fetch
  try {
    const store = memoryStore()
    const h = promos(BOT, store, { PROMO_TOKEN: 't' })
    await h.refresh()
    const a = gIn('a', 'S')
    const ho = gIn(undefined, 'S')
    const other = groups.filter((g) => groupArm(gcfg().campaigns[0]!, 'S', g)?.id === 'a')[1]!
    const secret = 'my secret plan: download that video'
    expect(await h.group(a, 'private', 'en', secret)).toBeNull()
    expect(await h.group(a, 'supergroup', 'en', 'nothing to see')).toBeNull()
    // two replies at once in one group: one promo
    const [d1, d2] = await Promise.all([h.group(a, 'supergroup', 'en', secret), h.group(a, 'group', 'en', secret)])
    expect([d1!.promo, d2!.promo].filter(Boolean)).toHaveLength(1)
    await h.record(d1)
    await h.record(d2)
    expect((await h.group(a, 'group', 'en', secret))!.promo).toBeUndefined() // capped for 7 days
    const dh = await h.group(ho, 'group', 'en', secret)
    expect(dh).toMatchObject({ arm: 'holdout' })
    await h.record(dh)
    // admins turn promos off: nothing more in that group, not even seen
    expect(await h.groupOn(other)).toBe(true)
    expect(await h.setGroup(other, false)).toBe(true)
    expect(await h.groupOn(other)).toBe(false)
    expect(await h.group(other, 'group', 'en', secret)).toBeNull()
    await h.setGroup(other, true)
    expect((await h.group(other, 'group', 'en', secret))!.promo).toBeDefined()
    await h.removed(a)
    await h.removed(ho)
    await h.removed(-42) // never seen: nothing
    h.blocked(1) // a private block is not a group event
    await h.flush()
    const events = JSON.parse(sent.at(-1)!.body!).events as { v: string; k: string; u: string }[]
    expect(events.map((e) => `${e.v}:${e.k}`)).toEqual([
      'a:seen',
      'a:shown',
      'holdout:seen',
      'a:optout',
      'a:removed',
      'holdout:removed',
    ])
    expect(events[0]!.u).toBe(unitOf('S', 'gp1', a))
    // the text goes nowhere; the group id stays in the bot's own store
    expect(JSON.stringify(sent) + JSON.stringify([...store.map])).not.toContain('secret')
    expect(JSON.stringify(sent)).not.toContain(String(a).slice(1))
    expect(store.map.get(`group-shown:${a}`)).toBeDefined()
    // the cap across bots holds only the salted group hash, never the group id or a campaign
    expect(capped.bodies.every((b) => Object.keys(JSON.parse(b)).every((k) => ['g', 'k', 'at'].includes(k)))).toBe(true)
    expect(capped.claims.has(groupKey('S', a))).toBe(true)
    expect(capped.bodies.join()).not.toContain(String(a).slice(1))
  } finally {
    globalThis.fetch = real
  }
})

test('hook in groups: the cap is used only when the button went out; early events wait for the config', async () => {
  const sent: { url: string; body?: string }[] = []
  const real = globalThis.fetch
  const capped = capServer()
  let up = false
  globalThis.fetch = (async (url: string, init?: { body?: string }) => {
    sent.push({ url, body: init?.body })
    if (!up) return new Response('down', { status: 503 })
    if (url.includes('/salt?bot=banofbot')) return new Response(JSON.stringify({ salt: 'S' }))
    if (url.endsWith('campaigns.json')) return new Response(JSON.stringify(gcfg()))
    if (url.endsWith('/go/group')) return capped.handle(init!.body!)
    return new Response('{"stored": 1}')
  }) as typeof fetch
  try {
    const store = memoryStore()
    const h = promos(BOT, store, { PROMO_TOKEN: 't' })
    const a = gIn('a', 'S')
    // removed and /promos off before the config could be read: kept, sent once it is
    await store.set(`seen:gp1:${unitOf('S', 'gp1', a)}`, '2026-11-01')
    await h.removed(a)
    await h.refresh()
    up = true
    await h.refresh()
    const text = 'download it'
    // the button didn't go out: seen only, and the group can still get it
    const d1 = await h.group(a, 'group', 'en', text)
    expect(d1!.promo).toBeDefined()
    expect((await h.group(a, 'group', 'en', text))!.promo).toBeUndefined() // reserved meanwhile
    await h.record(d1, false)
    expect(store.map.get(`group-shown:${a}`)).toBeUndefined()
    // the reply failed outright: released, nothing recorded
    const d2 = await h.group(a, 'group', 'en', text)
    expect(d2!.promo).toBeDefined()
    h.release(d2)
    const d3 = await h.group(a, 'group', 'en', text)
    expect(d3!.promo).toBeDefined()
    await h.record(d3)
    expect(Number(store.map.get(`group-shown:${a}`))).toBeGreaterThan(0)
    expect((await h.group(a, 'group', 'en', text))!.promo).toBeUndefined()
    await h.flush()
    const events = JSON.parse(sent.at(-1)!.body!).events as { v: string; k: string }[]
    expect(events.map((e) => `${e.v}:${e.k}`)).toEqual(['a:removed', 'a:seen', 'a:shown'])
    // a store that can't be read: /promos can't say promos are on
    const broken = { get: async () => Promise.reject(new Error('db down')), set: async () => undefined }
    expect(await promos(BOT, broken, { PROMO_TOKEN: 't' }).groupOn(a)).toBeUndefined()
    expect(await h.groupOn(a)).toBe(true)
  } finally {
    globalThis.fetch = real
  }
})

test('hook in groups: a store that fails after the button went out never loses seen or shown', async () => {
  const sent: { url: string; body?: string }[] = []
  const real = globalThis.fetch
  const capped = capServer()
  globalThis.fetch = (async (url: string, init?: { body?: string }) => {
    sent.push({ url, body: init?.body })
    if (url.includes('/salt?bot=banofbot')) return new Response(JSON.stringify({ salt: 'S' }))
    if (url.endsWith('campaigns.json')) return new Response(JSON.stringify(gcfg()))
    if (url.endsWith('/go/group')) return capped.handle(init!.body!)
    return new Response('{"stored": 1}')
  }) as typeof fetch
  try {
    const mem = memoryStore()
    let down: 'none' | 'writes' | 'all' = 'none'
    const store = {
      get: async (k: string) => (down === 'all' ? Promise.reject(new Error('db down')) : mem.get(k)),
      set: async (k: string, v: string) => (down === 'none' ? mem.set(k, v) : Promise.reject(new Error('db down'))),
    }
    const h = promos(BOT, store, { PROMO_TOKEN: 't' })
    await h.refresh()
    const [a, b] = groups.filter((g) => groupArm(gcfg().campaigns[0]!, 'S', g)?.id === 'a')
    // the group-shown and seen writes fail
    const d1 = await h.group(a!, 'group', 'en', 'download it')
    expect(d1!.promo).toBeDefined()
    down = 'writes'
    await h.record(d1)
    // nothing can be read or written at all
    down = 'none'
    const d2 = await h.group(b!, 'group', 'en', 'download it')
    expect(d2!.promo).toBeDefined()
    down = 'all'
    await h.record(d2)
    await h.flush()
    const events = JSON.parse(sent.at(-1)!.body!).events as { v: string; k: string; u: string }[]
    expect(events.map((e) => `${e.v}:${e.k}`)).toEqual(['a:seen', 'a:shown', 'a:seen', 'a:shown'])
    expect(events[0]!.u).toBe(unitOf('S', 'gp1', a!))
    expect(events[2]!.u).toBe(unitOf('S', 'gp1', b!))
    // the process still holds each group's cap
    down = 'none'
    expect((await h.group(a!, 'group', 'en', 'download it'))!.promo).toBeUndefined()
  } finally {
    globalThis.fetch = real
  }
})

test('hook in groups: one promo per group per 7 days across bots, on the go service', async () => {
  const real = globalThis.fetch
  const capped = capServer()
  let capDown = false
  const two = (): Config => {
    const c = gcfg()
    return {
      ...c,
      bots: { ...c.bots, randy: { enabled: true, code: 'randy' } },
      campaigns: [...c.campaigns, { ...c.campaigns[0]!, id: 'gp9', bot: 'randy' }],
    }
  }
  globalThis.fetch = (async (url: string, init?: { body?: string }) => {
    if (url.includes('/salt?bot=')) return new Response(JSON.stringify({ salt: 'S' }))
    if (url.endsWith('campaigns.json')) return new Response(JSON.stringify(two()))
    if (url.endsWith('/go/group')) return capDown ? new Response('down', { status: 502 }) : capped.handle(init!.body!)
    return new Response('{"stored": 1}')
  }) as typeof fetch
  try {
    const ban = promos(BOT, memoryStore(), { PROMO_TOKEN: 't' })
    const randy = promos('randy', memoryStore(), { PROMO_TOKEN: 't' })
    await ban.refresh()
    await randy.refresh()
    const both = groups.find(
      (g) => groupArm(two().campaigns[0]!, 'S', g)?.id === 'a' && groupArm(two().campaigns[1]!, 'S', g)?.id === 'a',
    )!
    const text = 'download this'
    // a group whose claim failed on the service: no promo, and the next reply asks again
    capDown = true
    const down = await ban.group(both, 'group', 'en', text)
    expect(down).toMatchObject({ campaign: 'gp1', arm: 'a' })
    expect(down!.promo).toBeUndefined()
    capDown = false
    // Banofbot shows it; Randy, in the same group, the same week: no promo (still seen)
    const d = await ban.group(both, 'group', 'en', text)
    expect(d!.promo).toBeDefined()
    await ban.record(d)
    const r = await randy.group(both, 'supergroup', 'en', text)
    expect(r).toMatchObject({ campaign: 'gp9', arm: 'a' })
    expect(r!.promo).toBeUndefined()
    await randy.record(r)
    // even when the service forgets the claim, Randy keeps Banofbot's week in memory
    capped.claims.clear()
    const r2 = await randy.group(both, 'group', 'en', text)
    expect(r2!.promo).toBeUndefined()
    // a reply that didn't carry the button, or failed: the claim is released, so another bot can have the week
    const other = groups.filter(
      (g) => groupArm(two().campaigns[0]!, 'S', g)?.id === 'a' && groupArm(two().campaigns[1]!, 'S', g)?.id === 'a',
    )[1]!
    const r3 = await randy.group(other, 'group', 'en', text)
    expect(r3!.promo).toBeDefined()
    expect(capped.claims.has(groupKey('S', other))).toBe(true)
    await randy.record(r3, false)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(capped.claims.has(groupKey('S', other))).toBe(false)
    const b3 = await ban.group(other, 'group', 'en', text)
    expect(b3!.promo).toBeDefined()
    ban.release(b3)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(capped.claims.has(groupKey('S', other))).toBe(false)
  } finally {
    globalThis.fetch = real
  }
})

test('matches: campaign ids now, the decision later, no text kept', async () => {
  const real = globalThis.fetch
  const capped = capServer()
  globalThis.fetch = (async (url: string, init?: { body?: string }) => {
    if (url.includes('/salt?bot=')) return new Response(JSON.stringify({ salt: 'S' }))
    if (url.endsWith('campaigns.json')) return new Response(JSON.stringify(gcfg()))
    if (url.endsWith('/go/group')) return capped.handle(init!.body!)
    return new Response('{"stored": 1}')
  }) as typeof fetch
  try {
    const h = promos(BOT, memoryStore(), { PROMO_TOKEN: 't' })
    expect(h.matches('download it')).toEqual([]) // no config yet
    await h.refresh()
    expect(h.matches('download it')).toEqual(['gp1'])
    expect(h.matches('nothing here')).toEqual([])
    expect(h.matches(undefined)).toEqual([])
    const a = gIn('a', 'S')
    expect(await h.group(a, 'group', 'en', [])).toBeNull()
    expect(await h.group(a, 'group', 'en', ['gp7'])).toBeNull()
    expect((await h.group(a, 'group', 'en', ['gp1']))!.promo).toBeDefined()
    expect(decideGroup(gcfg(), BOT, 's', a, 'en', ['gp1'], undefined)).not.toBeNull()
  } finally {
    globalThis.fetch = real
  }
})

test('decide: several running private campaigns split users, nobody is in two', () => {
  const base = cfg()
  const two: Config = { ...base, campaigns: [base.campaigns[0]!, { ...base.campaigns[0]!, id: 'p2', target: 'https://t.me/randymbot' }] }
  const seen: Record<string, number> = { p1: 0, p2: 0 }
  for (const u of users) {
    const d = decide(two, BOT, 's', u, 'private', 'en', undefined)!
    // the same person always lands in the same campaign
    expect(decide(two, BOT, 's', u, 'private', 'en', undefined)!.campaign).toBe(d.campaign)
    seen[d.campaign]!++
  }
  expect(seen.p1! / users.length).toBeCloseTo(0.5, 1)
  expect(seen.p2! / users.length).toBeCloseTo(0.5, 1)
  // a campaign that isn't running leaves everyone to the other
  const stopped: Config = { ...two, campaigns: [two.campaigns[0]!, { ...two.campaigns[1]!, status: 'stopped' }] }
  expect(decide(stopped, BOT, 's', users[0]!, 'private', 'en', undefined)!.campaign).toBe('p1')
})
