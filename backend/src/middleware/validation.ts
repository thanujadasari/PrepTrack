import type { Context } from 'hono'
import { z } from 'zod'
import { fail } from '../utils/errors'

const check = <T extends z.ZodType>(schema: T, data: unknown): z.infer<T> => {
  const result = schema.safeParse(data)
  if (!result.success) {
    const issue = result.error.issues[0]
    fail(400, `${issue.path.join('.') || 'Request'}: ${issue.message}`)
  }
  return result.data as z.infer<T>
}
export const body = async <T extends z.ZodType>(c: Context, schema: T) => check(schema, await c.req.json().catch(() => null))
export const query = <T extends z.ZodType>(c: Context, schema: T) => check(schema, c.req.query())
export const paramId = (c: Context) => check(z.uuid(), c.req.param('id'))

export const isoDate = z.iso.date()
export const platformId = z.enum(['leetcode', 'hackerrank', 'geeksforgeeks', 'codechef', 'codeforces'])
