<?php
// MySQL through PDO. Every query uses placeholders; nothing from a visitor is ever pasted into SQL.
declare(strict_types=1);

function db_connect(array $c): PDO {
  $host = (string) ($c['host'] ?? 'localhost');
  $port = (int) ($c['port'] ?? 3306);
  $dsn = str_starts_with($host, '/')
    ? "mysql:unix_socket=$host;dbname={$c['name']};charset=utf8mb4"
    : "mysql:host=$host;port=$port;dbname={$c['name']};charset=utf8mb4";
  $pdo = new PDO($dsn, (string) $c['user'], (string) $c['pass'], [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES => false,
    PDO::ATTR_TIMEOUT => 8,
  ]);
  // Times are stored in UTC; defaults like CURRENT_TIMESTAMP follow this.
  $pdo->exec("SET time_zone = '+00:00', NAMES utf8mb4 COLLATE utf8mb4_unicode_ci");
  return $pdo;
}

function db(): PDO {
  static $pdo = null;
  if ($pdo === null) $pdo = db_connect(config()['db'] ?? []);
  return $pdo;
}

function q(string $sql, array $args = []): PDOStatement {
  $st = db()->prepare($sql);
  foreach (array_values(array_is_list($args) ? $args : []) as $i => $v) $st->bindValue($i + 1, $v, is_int($v) ? PDO::PARAM_INT : (is_bool($v) ? PDO::PARAM_INT : ($v === null ? PDO::PARAM_NULL : PDO::PARAM_STR)));
  if (!array_is_list($args)) foreach ($args as $k => $v) $st->bindValue(':' . ltrim((string) $k, ':'), is_bool($v) ? (int) $v : $v, is_int($v) || is_bool($v) ? PDO::PARAM_INT : ($v === null ? PDO::PARAM_NULL : PDO::PARAM_STR));
  $st->execute();
  return $st;
}
function rows(string $sql, array $args = []): array { return q($sql, $args)->fetchAll(); }
function row(string $sql, array $args = []): ?array { $r = q($sql, $args)->fetch(); return $r === false ? null : $r; }
function val(string $sql, array $args = []) { $v = q($sql, $args)->fetchColumn(); return $v === false ? null : $v; }

// INSERT from an array of column => value. Returns the number of rows written (0 when IGNORE skipped a duplicate).
function insert(string $table, array $data, bool $ignore = false): int {
  $cols = array_keys($data);
  $sql = 'INSERT ' . ($ignore ? 'IGNORE ' : '') . "INTO `$table` (`" . implode('`, `', $cols) . '`) VALUES (' . implode(', ', array_fill(0, count($cols), '?')) . ')';
  return q($sql, array_map(fn($v) => is_bool($v) ? (int) $v : $v, array_values($data)))->rowCount();
}
// UPDATE table SET ... WHERE <where with ? placeholders>.
function update(string $table, array $data, string $where, array $args = []): int {
  if (!$data) return 0;
  $set = implode(', ', array_map(fn($c) => "`$c` = ?", array_keys($data)));
  return q("UPDATE `$table` SET $set WHERE $where", array_merge(array_map(fn($v) => is_bool($v) ? (int) $v : $v, array_values($data)), $args))->rowCount();
}
// "?, ?, ?" for an IN (...) list.
function in_list(array $items): string { return $items ? implode(', ', array_fill(0, count($items), '?')) : 'NULL'; }

function uuid(): string {
  $b = random_bytes(16);
  $b[6] = chr((ord($b[6]) & 0x0f) | 0x40);
  $b[8] = chr((ord($b[8]) & 0x3f) | 0x80);
  return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
}

function jdecode($v): array { if (is_array($v)) return $v; $d = json_decode((string) ($v ?? ''), true); return is_array($d) ? $d : []; }
function jencode($v): string { return json_encode($v, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE) ?: '{}'; }

// Runs schema.sql, one statement at a time (the file has no semicolons inside statements).
function run_schema(PDO $pdo): void {
  $sql = (string) file_get_contents(APP . '/schema.sql');
  $sql = preg_replace('/^\s*--.*$/m', '', $sql);
  foreach (array_filter(array_map('trim', explode(';', $sql))) as $stmt) $pdo->exec($stmt);
}
