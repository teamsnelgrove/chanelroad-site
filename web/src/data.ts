import {useSql} from '@sqlrooms/duckdb';
import {useEffect, useState} from 'react';
import type * as arrow from 'apache-arrow';
import {useRoomStore} from './store';

/** Quote a string for SQL. */
export const q = (s: string) => `'${s.replaceAll("'", "''")}'`;

/** Rows of a query as plain objects. BIGINTs (counts, dollar figures) arrive
 *  as bigint, which breaks arithmetic; every value here fits a double. */
export function useRows<T>(query: string, enabled = true): T[] | undefined {
  const ready = useRoomStore((s) => s.catalogReady);
  const {data, error} = useSql<T>({query, enabled: ready && enabled});
  if (error) console.error(error, query);
  return data
    ?.toArray()
    .map((r) => Object.fromEntries(Object.entries({...(r as object)}).map(([k, v]) => [k, typeof v === 'bigint' ? Number(v) : v])) as T);
}

/** Arrow tables for several queries at once, keyed like the input. */
export function useTables(queries: Record<string, string>) {
  const ready = useRoomStore((s) => s.catalogReady);
  const connector = useRoomStore((s) => s.db.connector);
  const [tables, setTables] = useState<Record<string, arrow.Table>>();
  const key = JSON.stringify(queries);
  useEffect(() => {
    if (!ready) return;
    let live = true;
    const entries = Object.entries(queries);
    Promise.all(entries.map(([, sql]) => connector.query(sql)))
      .then((results) => {
        if (live) setTables(Object.fromEntries(entries.map(([id], i) => [id, results[i] as arrow.Table])));
      })
      .catch((e) => console.error(e));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, key]);
  return tables;
}

export const money = (n: number | null | undefined) =>
  n == null ? '—' : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : `$${Math.round(n / 1000)}k`;
export const pct = (n: number | null | undefined, digits = 1) => (n == null ? '—' : `${n.toFixed(digits)}%`);
export const num = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('en-US'));
