import pg from 'pg'

// Return dates as plain "YYYY-MM-DD" strings, so time zones cannot shift them.
pg.types.setTypeParser(1082, (v) => v)

// Workers cannot share connections between requests, so each request gets its own small pool.
export const createPool = (connectionString: string) => new pg.Pool({ connectionString, max: 3 })

export async function transaction<T>(db: pg.Pool, work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect()
  try {
    await client.query('begin')
    const result = await work(client)
    await client.query('commit')
    return result
  } catch (error) {
    await client.query('rollback')
    throw error
  } finally {
    client.release()
  }
}
