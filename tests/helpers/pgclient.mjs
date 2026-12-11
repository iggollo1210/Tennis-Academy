// Cliente falso con la misma forma que supabase-js (from/select/order/range y rpc),
// pero que ejecuta contra el Postgres real en memoria con RLS, como un usuario concreto.
import { as } from './pg.mjs';

export function pgClient(db, uid) {
  return {
    from(t) {
      const orders = [];
      const q = {
        select() { return q; },
        order(c) { orders.push(c); return q; },
        async range(a, b) {
          try {
            const r = await as(db, uid, (d) => d.query(
              `select to_jsonb(x) j from ${t} x ${orders.length ? 'order by ' + orders.map((c) => `x.${c}`).join(',') : ''} limit ${b - a + 1} offset ${a}`));
            return { data: r.rows.map((x) => x.j), error: null };
          } catch (e) { return { data: null, error: e }; }
        },
      };
      return q;
    },
    async rpc(name, args) {
      try { await as(db, uid, (d) => d.query(`select ${name}($1::jsonb)`, [JSON.stringify(args.p)])); return { error: null }; }
      catch (e) { return { error: e }; }
    },
  };
}
