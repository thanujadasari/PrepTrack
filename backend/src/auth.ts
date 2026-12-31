import { betterAuth } from 'better-auth'
import type { Pool } from 'pg'
import { allowedOrigins, type Env } from './env'
import { sendResetEmail } from './utils/email'

export const createAuth = (env: Env, db: Pool, waitUntil?: (p: Promise<unknown>) => void) =>
  betterAuth({
    database: db,
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.APP_URL,
    trustedOrigins: allowedOrigins(env),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      autoSignIn: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => sendResetEmail(env, user.email, url),
    },
    user: { deleteUser: { enabled: true } },
    rateLimit: { enabled: true, storage: 'database' },
    advanced: {
      ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] },
      ...(waitUntil ? { backgroundTasks: { handler: waitUntil } } : {}),
    },
  })
