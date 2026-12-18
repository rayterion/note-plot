import { DatabaseSync } from 'node:sqlite'
import { SCHEMA, type D1Like, type D1Statement } from '../d1Store'

/** Um D1 de mentira em cima do SQLite do Node: o SQL de verdade roda, só a rede some. */
export class SqliteD1 implements D1Like {
  constructor(private readonly db: DatabaseSync) {}

  prepare(sql: string): D1Statement {
    return new SqliteStatement(this.db, sql, [])
  }

  async batch(statements: D1Statement[]): Promise<unknown[]> {
    this.db.exec('BEGIN')
    try {
      const out: unknown[] = []
      for (const s of statements) out.push(await s.run())
      this.db.exec('COMMIT')
      return out
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }
}

class SqliteStatement implements D1Statement {
  constructor(
    private readonly db: DatabaseSync,
    private readonly sql: string,
    private readonly values: unknown[]
  ) {}

  bind(...values: unknown[]): D1Statement {
    // O D1 recusa mais de 100 parâmetros por consulta; o fake também, para o teste pegar o erro.
    if (values.length > 100) throw new Error('too many SQL variables')
    return new SqliteStatement(this.db, this.sql, values)
  }

  async run(): Promise<unknown> {
    this.db.prepare(this.sql).run(...(this.values as never[]))
    return {}
  }

  async all<T>(): Promise<{ results: T[] }> {
    return { results: this.db.prepare(this.sql).all(...(this.values as never[])) as T[] }
  }

  async first<T>(): Promise<T | null> {
    return (this.db.prepare(this.sql).get(...(this.values as never[])) as T | undefined) ?? null
  }
}

/** Um banco novo, já com as tabelas. */
export function newSqliteD1(): SqliteD1 {
  const db = new DatabaseSync(':memory:')
  db.exec(SCHEMA)
  return new SqliteD1(db)
}
