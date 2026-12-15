// Copies supabase/migrations/0001_admin.sql into lib/schema.generated.js, so the setup screen can install it.
// Runs before every build (npm run build).
import { readFileSync, writeFileSync } from "node:fs";
const sql = readFileSync(new URL("../supabase/migrations/0001_admin.sql", import.meta.url), "utf8");
writeFileSync(new URL("../lib/schema.generated.js", import.meta.url), `// Made by scripts/gen-schema.mjs from supabase/migrations/0001_admin.sql. Do not edit.\nexport const SCHEMA_SQL = ${JSON.stringify(sql)};\n`);
console.log("schema: lib/schema.generated.js written");
