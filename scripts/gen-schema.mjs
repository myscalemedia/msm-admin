// Copies db/schema.sql into lib/schema.generated.js, so the setup page can install it and notice when it changes.
// Runs before every build (npm run build) and dev start.
import { readFileSync, writeFileSync } from "node:fs";
const sql = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8");
const version = (sql.match(/values \('schema_version', '(\d+)'\)/) || [])[1];
if (!version) throw new Error("db/schema.sql must end by setting schema_version");
writeFileSync(new URL("../lib/schema.generated.js", import.meta.url), `// Made by scripts/gen-schema.mjs from db/schema.sql. Do not edit.\nexport const SCHEMA_VERSION = ${JSON.stringify(version)};\nexport const SCHEMA_SQL = ${JSON.stringify(sql)};\n`);
console.log(`schema: lib/schema.generated.js written (version ${version})`);
