import Telegraf from 'telegraf'

// handlerTimeout 1: polling doesn't wait for a batch's handlers (a slow speller or Glavred call would
// hold every other update); the deploy drain still waits for them
export const bot = new Telegraf(process.env.TOKEN, { handlerTimeout: 1 } as any)
bot.options.channelMode = true
