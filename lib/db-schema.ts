import { pool } from './database'

const globalForSchema = globalThis as typeof globalThis & {
  __matedriveSchemaCache?: Map<string, Set<string>>
  __matedriveSchemaPromises?: Map<string, Promise<Set<string>>>
}

function getCache(): Map<string, Set<string>> {
  if (!globalForSchema.__matedriveSchemaCache) {
    globalForSchema.__matedriveSchemaCache = new Map()
  }
  return globalForSchema.__matedriveSchemaCache
}

function getPromises(): Map<string, Promise<Set<string>>> {
  if (!globalForSchema.__matedriveSchemaPromises) {
    globalForSchema.__matedriveSchemaPromises = new Map()
  }
  return globalForSchema.__matedriveSchemaPromises
}

/** 连接池热重载时清空表结构缓存 */
export function clearDbSchemaCache(): void {
  globalForSchema.__matedriveSchemaCache?.clear()
  globalForSchema.__matedriveSchemaPromises?.clear()
}

/**
 * 通过 information_schema.columns 只读查询并缓存指定表的列名集合，
 * 用于兼容不同 TeslaMate 版本的字段差异，避免老库抛出 42703 (column does not exist)。
 */
export async function getTableColumns(tableName: string): Promise<Set<string>> {
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return new Set<string>()
  }

  const key = tableName.trim().toLowerCase()
  const cached = getCache().get(key)
  if (cached) return cached

  const pending = getPromises().get(key)
  if (pending) return pending

  const promise = pool
    .query(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = ANY(current_schemas(false))
         AND table_name = $1`,
      [key]
    )
    .then((res) => {
      const cols = new Set<string>(
        res.rows.map((r: { column_name?: string }) => String(r.column_name || '').toLowerCase())
      )
      if (cols.size > 0) {
        getCache().set(key, cols)
      }
      getPromises().delete(key)
      return cols
    })
    .catch(() => {
      getPromises().delete(key)
      return new Set<string>()
    })

  getPromises().set(key, promise)
  return promise
}

/** 若列存在则返回安全引用（支持别名），否则返回 NULL::castType AS outputName */
export function colOrNull(
  cols: Set<string>,
  alias: string | null,
  column: string,
  castType?: string,
  asAlias?: string
): string {
  const outputName = asAlias || column
  if (cols.has(column.toLowerCase())) {
    const ref = alias ? `${alias}.${column}` : column
    return asAlias ? `${ref} AS ${outputName}` : ref
  }
  const nullExpr = castType ? `NULL::${castType}` : 'NULL'
  return `${nullExpr} AS ${outputName}`
}

/** 从多个候选列中按优先级生成 COALESCE(...) 表达式，全部缺失时返回 NULL::castType */
export function coalesceColsExpr(
  cols: Set<string>,
  alias: string | null,
  candidates: readonly string[],
  castType = 'double precision'
): string {
  const present = candidates
    .filter((c) => cols.has(c.toLowerCase()))
    .map((c) => (alias ? `${alias}.${c}` : c))
  if (present.length === 0) return `NULL::${castType}`
  if (present.length === 1) return present[0]
  return `COALESCE(${present.join(', ')})`
}
