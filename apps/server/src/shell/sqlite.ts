// `Sql` over node:sqlite, for a room and for the counter.
import type { DatabaseSync } from 'node:sqlite';
import type { Sql, Value } from '../room/ports.js';

export function nodeSql(db: DatabaseSync): Sql {
  return {
    run: <Row>(query: string, ...values: Value[]) => db.prepare(query).all(...values) as Row[],
    transaction(work) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = work();
        db.exec('COMMIT');
        return result;
      } catch (error) {
        if (db.isTransaction) db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
