import * as mongoose from 'mongoose'

// Keep Mongoose 6's strict filters (Mongoose 7+ defaults strictQuery to false)
mongoose.set('strictQuery', true)

mongoose.connect(process.env.MONGO)

export * from './User'
export * from './GlvrdHint'
