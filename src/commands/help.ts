import { ContextMessageUpdate } from 'telegraf'
import { startPayload } from '../helpers/promo'
import { promo, replyWithPromo } from '../helpers/promoHook'

export async function handleHelp(ctx: ContextMessageUpdate) {
  // another bot's campaign link brought this user here (/start <campaign>-<variant>-<bot>)
  const payload = ctx.chat.type === 'private' ? startPayload(ctx.message.text) : undefined
  if (payload) {
    const created = new Date((ctx.dbuser as any).createdAt).getTime()
    await promo.arrived(ctx.from.id, payload, Date.now() - created < 10 * 60_000)
  }
  await replyWithPromo(ctx, ctx.i18n.t('help'))
}
