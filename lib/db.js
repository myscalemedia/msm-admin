// The database: Netlify Database (Postgres). Netlify puts its address in NETLIFY_DB_URL on every deploy.
// db().from("table") gives the same small query builder the pages were written against
// (select / insert / upsert / update / delete, filters, order, limit, single), turned into plain SQL here.
// Server only: the browser never talks to the database.
import "server-only";
import postgres from "postgres";
import { env } from "./env";

// Timestamps come back as ISO strings ("2026-12-15T10:30:00.000Z"), JSON as objects.
const iso = (x) => {
  const d = new Date(String(x).replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));
  return Number.isNaN(d.getTime()) ? x : d.toISOString();
};

let pool = null;
export function pg() {
  if (!env.dbUrl) throw new Error("No database yet. In Netlify: Data & Storage, Database, create one, then redeploy.");
  return (pool ||= postgres(env.dbUrl, {
    max: Number(process.env.DB_POOL_MAX) || 3,
    prepare: false, // works through connection poolers
    idle_timeout: 20,
    connect_timeout: 15,
    ssl: /localhost|127\.0\.0\.1/.test(env.dbUrl) ? false : "require",
    onnotice: () => {},
    types: { stamp: { to: 1184, from: [1114, 1184], serialize: (x) => x, parse: iso } },
  }));
}

// One SQL statement with $1, $2… parameters. Objects and arrays are sent as they are (the driver writes them for
// the column's type, e.g. JSON for jsonb).
export async function query(text, params = []) {
  return [...(await pg().unsafe(text, params))];
}

// For errors the pages show or check: a message, and Postgres's code (23505 = already exists).
const asError = (e) => ({ message: e.message, code: e.code });

// ------------------------------------------------------------------------------------------------ query builder
const qi = (c) => `"${String(c).replace(/"/g, "")}"`;
// embedded rows: "clients(name)" on a table with client_id is the one client; on clients it is the list
const REL = { clients: "client_id", website_inquiries: "inquiry_id", meetings: "meeting_id", conversations: "conversation_id" };

function splitTop(s) {
  const out = [];
  let depth = 0, cur = "", quoted = false;
  for (const ch of s) {
    if (ch === '"') quoted = !quoted;
    if (!quoted) {
      if (ch === "(") depth++;
      if (ch === ")") depth--;
      if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; continue; }
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

// Column names and primary keys, read once per server start.
let META = null;
async function meta() {
  if (META) return META;
  const cols = await query("select table_name, column_name from information_schema.columns where table_schema = 'public'");
  const pks = await query(`select tc.table_name, kcu.column_name from information_schema.table_constraints tc
    join information_schema.key_column_usage kcu using (constraint_name, table_schema)
    where tc.table_schema = 'public' and tc.constraint_type = 'PRIMARY KEY'`);
  const COLS = {}, PK = {};
  for (const r of cols) (COLS[r.table_name] ||= []).push(r.column_name);
  for (const r of pks) PK[r.table_name] = r.column_name;
  if (Object.keys(COLS).length) META = { COLS, PK }; // not cached while the tables are still missing
  return { COLS, PK };
}
export const forgetMeta = () => { META = null; };

class Query {
  constructor(table) { this.t = table; this.op = "select"; this.w = []; this.p = []; this.ord = []; this.cols = "*"; this.opts = {}; }
  P(v) { this.p.push(v); return `$${this.p.length}`; }

  select(cols = "*", opts = {}) { if (this.op === "select") { this.cols = cols; this.opts = opts; } else this.ret = cols; return this; }
  insert(rows, o = {}) { this.op = "insert"; this.rows = [].concat(rows); this.o = o; return this; }
  upsert(rows, o = {}) { this.op = "upsert"; this.rows = [].concat(rows); this.o = o; return this; }
  update(values) { this.op = "update"; this.vals = values; return this; }
  delete() { this.op = "delete"; return this; }

  expr(c, op, v) {
    const col = qi(c);
    if (typeof v === "string" && v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
    switch (op) {
      case "eq": return v === null ? `${col} is null` : `${col}::text = ${this.P(String(v))}`;
      case "neq": return `${col}::text <> ${this.P(String(v))}`;
      case "gt": return `${col} > ${this.P(v)}`;
      case "gte": return `${col} >= ${this.P(v)}`;
      case "lt": return `${col} < ${this.P(v)}`;
      case "lte": return `${col} <= ${this.P(v)}`;
      case "ilike": return `${col}::text ilike ${this.P(String(v).replace(/\*/g, "%"))}`;
      case "like": return `${col}::text like ${this.P(String(v).replace(/\*/g, "%"))}`;
      case "is": return v === null || v === "null" ? `${col} is null` : `${col} is ${v === true || v === "true" ? "true" : "false"}`;
      case "in": {
        const arr = Array.isArray(v) ? v : String(v).replace(/^\(|\)$/g, "").split(",");
        return `${col}::text = any(${this.P(arr.map(String))}::text[])`;
      }
      case "contains": return `${col} @> ${this.P(v)}::jsonb`;
      default: throw new Error(`Unsupported filter: ${op}`);
    }
  }
  // "column.op.value" and "column.not.op.value", as used inside or()
  one(x) {
    const i = x.indexOf("."), rest = x.slice(i + 1), j = rest.indexOf("."), op = rest.slice(0, j);
    if (op !== "not") return this.expr(x.slice(0, i), op, rest.slice(j + 1));
    const r2 = rest.slice(j + 1), k = r2.indexOf(".");
    return `not (${this.expr(x.slice(0, i), r2.slice(0, k), r2.slice(k + 1))})`;
  }
  orExpr(s) {
    return "(" + splitTop(s).map((part) => (part.startsWith("and(") ? "(" + splitTop(part.slice(4, -1)).map((x) => this.one(x)).join(" and ") + ")" : this.one(part))).join(" or ") + ")";
  }

  eq(c, v) { this.w.push(this.expr(c, "eq", v)); return this; }
  neq(c, v) { this.w.push(this.expr(c, "neq", v)); return this; }
  gt(c, v) { this.w.push(this.expr(c, "gt", v)); return this; }
  gte(c, v) { this.w.push(this.expr(c, "gte", v)); return this; }
  lt(c, v) { this.w.push(this.expr(c, "lt", v)); return this; }
  lte(c, v) { this.w.push(this.expr(c, "lte", v)); return this; }
  ilike(c, v) { this.w.push(this.expr(c, "ilike", v)); return this; }
  like(c, v) { this.w.push(this.expr(c, "like", v)); return this; }
  is(c, v) { this.w.push(this.expr(c, "is", v)); return this; }
  in(c, v) { this.w.push(this.expr(c, "in", v)); return this; }
  contains(c, v) { this.w.push(this.expr(c, "contains", v)); return this; }
  not(c, op, v) { this.w.push(`not (${this.expr(c, op, v)})`); return this; }
  filter(c, op, v) { this.w.push(this.expr(c, op, v)); return this; }
  match(o) { for (const [k, v] of Object.entries(o)) this.eq(k, v); return this; }
  or(s) { this.w.push(this.orExpr(s)); return this; }
  order(c, o = {}) {
    this.ord.push(`${qi(c)} ${o.ascending === false ? "desc" : "asc"}${o.nullsFirst === true ? " nulls first" : o.nullsFirst === false ? " nulls last" : ""}`);
    return this;
  }
  limit(n) { this.lim = Number(n); return this; }
  range(a, b) { this.off = Number(a); this.lim = Number(b) - Number(a) + 1; return this; }
  single() { this.mode = "single"; return this; }
  maybeSingle() { this.mode = "maybe"; return this; }

  selList(cols, base, M) {
    return splitTop(cols).map((c) => {
      const m = c.match(/^(\w+)(?:!\w+)?\((.*)\)$/);
      if (!m) return c === "*" ? "t.*" : `t.${qi(c)}`;
      const [, emb, inner] = m, ic = splitTop(inner).map((x) => (x === "*" ? "*" : qi(x))).join(", ");
      if ((M.COLS[base] || []).includes(REL[emb])) return `(select row_to_json(e) from (select ${ic} from public.${qi(emb)} where id = t.${qi(REL[emb])}) e) as ${qi(emb)}`;
      return `(select coalesce(json_agg(row_to_json(e)), '[]'::json) from (select ${ic} from public.${qi(emb)} where ${qi(REL[base])} = t.id) e) as ${qi(emb)}`;
    }).join(", ");
  }

  async exec() {
    const T = `public.${qi(this.t)}`, where = this.w.length ? ` where ${this.w.join(" and ")}` : "";
    let text, countText = null;
    try {
      if (this.op === "select") {
        const M = /\(/.test(this.cols) ? await meta() : null;
        text = `select ${M ? this.selList(this.cols, this.t, M) : this.selList(this.cols, this.t, { COLS: {} })} from ${T} t${where}`
          + `${this.ord.length ? ` order by ${this.ord.join(", ")}` : ""}${Number.isFinite(this.lim) ? ` limit ${this.lim}` : ""}${this.off ? ` offset ${this.off}` : ""}`;
        if (this.opts.count) countText = `select count(*)::int as c from ${T} t${where}`;
      } else if (this.op === "insert" || this.op === "upsert") {
        const keys = [...new Set(this.rows.flatMap((r) => Object.keys(r)))];
        const values = this.rows.map((r) => `(${keys.map((k) => (k in r && r[k] !== undefined ? this.P(r[k]) : "default")).join(", ")})`).join(", ");
        text = `insert into ${T} (${keys.map(qi).join(", ")}) values ${values}`;
        if (this.op === "upsert") {
          const conflictCols = (this.o.onConflict || (await meta()).PK[this.t]).split(",").map((s) => s.trim());
          const upd = keys.filter((k) => !conflictCols.includes(k));
          text += ` on conflict (${conflictCols.map(qi).join(", ")}) do ${this.o.ignoreDuplicates || !upd.length ? "nothing" : `update set ${upd.map((k) => `${qi(k)} = excluded.${qi(k)}`).join(", ")}`}`;
        }
        text += " returning *";
      } else if (this.op === "update") {
        const sets = Object.entries(this.vals).filter(([, v]) => v !== undefined).map(([k, v]) => `${qi(k)} = ${this.P(v)}`).join(", ");
        text = `update ${T} t set ${sets}${where} returning *`;
      } else {
        text = `delete from ${T} t${where} returning *`;
      }
      const headOnly = this.op === "select" && this.opts.head;
      let data = headOnly ? null : await query(text, this.p), count = null;
      if (countText) count = (await query(countText, this.p))[0].c;
      if (this.op !== "select" && this.ret === undefined && !this.mode) data = null;
      if (this.mode === "single") {
        if (!data || data.length !== 1) return { data: null, error: { message: "Expected exactly one row", code: "PGRST116" }, count };
        data = data[0];
      }
      if (this.mode === "maybe") {
        if (data && data.length > 1) return { data: null, error: { message: "Expected at most one row", code: "PGRST116" }, count };
        data = data ? data[0] || null : null;
      }
      return { data, error: null, count };
    } catch (e) {
      if (!/does not exist/.test(e.message || "")) console.error("[db]", e.message, "|", (text || "").slice(0, 300));
      return { data: null, error: asError(e), count: null };
    }
  }
  then(resolve, reject) { return this.exec().then(resolve, reject); }
}

const client = { from: (table) => new Query(table) };
export const db = () => client;
