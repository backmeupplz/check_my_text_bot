// Check my text's reply-promo hook (promo.ts, Prime Radiant's experiments): one per process
import * as mongoose from 'mongoose'
import { ContextMessageUpdate } from 'telegraf'
import { html, keyboard, mongoStore, promos } from './promo'

export const promo = promos('checkmytext', mongoStore(mongoose.connection.collection('promos') as any))

// A private reply with a promo line or button from a promo experiment (at most one per reply).
// Should Telegram refuse it with the promo (a long report past Telegram's limit, a bad campaign),
// it goes out without it
export async function replyWithPromo(ctx: ContextMessageUpdate, text: string) {
  const d = ctx.chat.type === 'private' ? await promo.decide(ctx.from.id, 'private', ctx.dbuser.language) : null
  for (const p of d?.promo ? [d.promo, undefined] : [undefined]) {
    try {
      await ctx.replyWithHTML(text + html(p), {
        disable_web_page_preview: true,
        reply_markup: keyboard(p),
      } as any)
    } catch (e) {
      // only a reply Telegram refused (400) goes out again; a timeout may have been delivered
      if ((e as any).code === 400 && p) continue
      // code and description only: the message of a network error carries the bot token
      console.error('Reply failed', (e as any).code, (e as any).description)
      return
    }
    await promo.record(d, !!p)
    return
  }
}
