<?php
// First run: the owner types the MySQL login (from Hostinger) and their own admin email and password.
// Creates the tables, makes every secret (encryption key, webhook secret, cron secret, push keys) and writes
// storage/config.php. Works only until the dashboard is installed.
declare(strict_types=1);

if (installed()) {
  render_auth('Installed', '<div class="stack" style="gap:6px"><h1>Already set up</h1><p class="lead">The dashboard is installed. Sign in to use it.</p></div><a class="btn btn--primary" href="/login">Sign in</a>');
  exit;
}

$checks = [
  ['PHP 8.1 or newer (this server: ' . PHP_VERSION . ')', PHP_VERSION_ID >= 80100],
  ['MySQL support (pdo_mysql)', extension_loaded('pdo_mysql')],
  ['OpenSSL', extension_loaded('openssl')],
  ['cURL', extension_loaded('curl')],
  ['mbstring', extension_loaded('mbstring')],
  ['The storage folder can be written', is_writable(ROOT . '/storage')],
];
$ready = !array_filter($checks, fn($c) => !$c[1]);

function allowed_db_host(string $h): bool {
  return (bool) preg_match('/^(localhost|127\.0\.0\.1|::1|\/.+|[a-z0-9.-]+\.(hstgr\.io|hstgr\.cloud|hostinger\.com))$/i', $h);
}

$err = null;
$v = ['db_host' => 'localhost', 'db_port' => '3306', 'db_name' => '', 'db_user' => '', 'name' => '', 'email' => '', 'app_url' => base_url(), 'timezone' => 'Asia/Karachi'];
if (is_post()) {
  check_csrf();
  foreach ($v as $k => $_) $v[$k] = p($k, 300);
  $dbPass = (string) ($_POST['db_pass'] ?? '');
  $pw = (string) ($_POST['password'] ?? ''); $pw2 = (string) ($_POST['confirm'] ?? '');
  $email = mb_strtolower($v['email']);
  $url = rtrim($v['app_url'], '/');
  if (!$ready) $err = 'Fix the items marked in red first.';
  elseif (!allowed_db_host($v['db_host'])) $err = 'Use the MySQL host from Hostinger (usually localhost).';
  elseif ($v['db_name'] === '' || $v['db_user'] === '') $err = 'Enter the database name and user from Hostinger.';
  elseif (!valid_email($email)) $err = 'Enter your email address.';
  elseif (!preg_match('#^https?://[a-z0-9.\-:\[\]]+$#i', $url)) $err = 'The dashboard address should look like https://admin.myscalemedia.com';
  elseif (!in_array($v['timezone'], timezone_identifiers_list(), true)) $err = 'Choose a time zone from the list.';
  else {
    try {
      $db = ['host' => $v['db_host'], 'port' => (int) ($v['db_port'] ?: 3306), 'name' => $v['db_name'], 'user' => $v['db_user'], 'pass' => $dbPass];
      $pdo = db_connect($db);
      run_schema($pdo);
      $owner = $pdo->query("SELECT COUNT(*) FROM admin_users")->fetchColumn();
      if ((int) $owner > 0) {
        // The config file was lost but the database has an owner: only that owner may reconnect.
        $st = $pdo->prepare('SELECT id, password_hash FROM admin_users WHERE email = ? AND role = ?');
        $st->execute([$email, 'owner']);
        $u = $st->fetch();
        if (!$u || !password_verify($pw, $u['password_hash'])) throw new RuntimeException('This database already has an owner. Enter that owner\'s email and password to reconnect.');
      } elseif ($e = password_problem($pw, $pw2)) {
        throw new RuntimeException($e);
      }
      $vapid = p256_new();
      $cfg = [
        'db' => $db,
        'app_url' => $url,
        'timezone' => $v['timezone'],
        'app_key' => bin2hex(random_bytes(32)),
        'website_webhook_secret' => bin2hex(random_bytes(32)),
        'cron_secret' => random_token(32),
        'meta_verify_token' => random_token(24),
        'gmail_push_token' => random_token(24),
        'vapid_public' => b64url($vapid['public']),
        'vapid_private_pem' => $vapid['pem'],
        'vapid_subject' => str_starts_with($url, 'https://') ? $url : 'mailto:' . $email,
        'installed_at' => gmdate('c'),
      ];
      $php = "<?php\n// My Scale Media admin: private settings written by /install. Never share this file or put it in Git.\nreturn " . var_export($cfg, true) . ";\n";
      $tmp = CONFIG_FILE . '.' . bin2hex(random_bytes(4)) . '.tmp';
      if (@file_put_contents($tmp, $php, LOCK_EX) === false || !@rename($tmp, CONFIG_FILE)) { @unlink($tmp); throw new RuntimeException('Could not write storage/config.php. Make the storage folder writable (755) and try again.'); }
      @chmod(CONFIG_FILE, 0600);
      if ((int) $owner === 0) {
        $id = uuid();
        $pdo->prepare('INSERT INTO admin_users (id, email, name, password_hash, role) VALUES (?, ?, ?, ?, ?)')->execute([$id, $email, $v['name'] !== '' ? mb_substr($v['name'], 0, 200) : null, password_hash($pw, PASSWORD_DEFAULT), 'owner']);
      }
      flash('good', 'Installed. Sign in with the email and password you just chose.');
      redirect('/login');
    } catch (PDOException $e) {
      $code = (int) ($e->errorInfo[1] ?? 0);
      $err = match (true) {
        $code === 1045 => 'MySQL did not accept that user and password.',
        $code === 1049 => 'There is no database with that name. Create it in Hostinger first (Databases, MySQL Databases).',
        $code === 1044 => 'That user has no access to this database. In Hostinger, the database and the user are created together.',
        $code === 2002 || $code === 2003 || $code === 2005 => 'Could not reach MySQL at that host. On Hostinger the host is usually localhost.',
        default => 'MySQL said: ' . mb_substr($e->getMessage(), 0, 200),
      };
    } catch (Throwable $e) {
      $err = $e->getMessage();
    }
  }
}

ob_start(); ?>
<div class="stack" style="gap:6px">
  <h1>Set up the dashboard</h1>
  <p class="lead">One time only. You need the MySQL database from Hostinger (Websites, Databases, MySQL Databases).</p>
</div>
<div class="check-list" style="margin:14px 0">
  <?php foreach ($checks as [$label, $ok]): ?>
    <div class="check-item <?= $ok ? 'is-ok' : 'is-no' ?>"><?= icon($ok ? 'checkCircle' : 'alert') ?><div><?= e($label) ?></div></div>
  <?php endforeach; ?>
</div>
<?= $err ? message_html(['bad', $err]) : '' ?>
<form method="post" class="stack" autocomplete="off">
  <?= csrf_field() ?>
  <h2 class="section-title" style="font-size:15px;margin-top:6px">Database</h2>
  <div class="form-grid">
    <label class="field"><span>MySQL host</span><input class="input" name="db_host" value="<?= e($v['db_host']) ?>" required></label>
    <label class="field"><span>Port</span><input class="input" name="db_port" value="<?= e($v['db_port']) ?>" inputmode="numeric"></label>
    <label class="field"><span>Database name</span><input class="input" name="db_name" value="<?= e($v['db_name']) ?>" required placeholder="u123456789_admin"></label>
    <label class="field"><span>Database user</span><input class="input" name="db_user" value="<?= e($v['db_user']) ?>" required placeholder="u123456789_admin"></label>
    <label class="field full"><span>Database password</span><input class="input" type="password" name="db_pass" autocomplete="new-password"></label>
  </div>
  <h2 class="section-title" style="font-size:15px;margin-top:6px">Your sign-in</h2>
  <div class="form-grid">
    <label class="field"><span>Your name</span><input class="input" name="name" value="<?= e($v['name']) ?>" maxlength="200"></label>
    <label class="field"><span>Email</span><input class="input" type="email" name="email" value="<?= e($v['email']) ?>" required autocomplete="username"></label>
    <label class="field"><span>Password</span><input class="input" type="password" name="password" minlength="<?= PASSWORD_MIN ?>" required autocomplete="new-password"><small>At least <?= PASSWORD_MIN ?> characters.</small></label>
    <label class="field"><span>Password again</span><input class="input" type="password" name="confirm" autocomplete="new-password"></label>
  </div>
  <h2 class="section-title" style="font-size:15px;margin-top:6px">Dashboard</h2>
  <div class="form-grid">
    <label class="field"><span>Address</span><input class="input" name="app_url" value="<?= e($v['app_url']) ?>" required></label>
    <label class="field"><span>Time zone</span><select class="select" name="timezone"><?php foreach (timezone_identifiers_list() as $z): ?><option<?= sel($z, $v['timezone']) ?>><?= e($z) ?></option><?php endforeach; ?></select></label>
  </div>
  <?= submit_btn('Install', 'Installing…') ?>
</form>
<?php render_auth('Set up', (string) ob_get_clean());
