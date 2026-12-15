<?php
// Choose a new password from a reset (or invite) link.
declare(strict_types=1);

$token = (string) ($_POST['token'] ?? g('token', 200));
$r = reset_row($token);
if (!$r) redirect('/login?e=link');
$msg = null;
if (is_post()) {
  check_csrf();
  $pw = (string) ($_POST['password'] ?? '');
  if ($problem = password_problem($pw, (string) ($_POST['confirm'] ?? ''))) $msg = ['bad', $problem];
  else {
    q('UPDATE admin_users SET password_hash = ? WHERE id = ?', [password_hash($pw, PASSWORD_DEFAULT), $r['user_id']]);
    q('UPDATE password_resets SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL', [$r['user_id']]);
    q('DELETE FROM sessions WHERE user_id = ?', [$r['user_id']]);
    q('DELETE FROM login_attempts WHERE email = ?', [$r['email']]);
    redirect('/login?e=reset');
  }
}
ob_start(); ?>
<div class="stack" style="gap:6px">
  <h1>Choose a new password</h1>
  <p class="lead">For <?= e($r['email']) ?>. At least <?= PASSWORD_MIN ?> characters; a short sentence works well.</p>
</div>
<form method="post" class="stack">
  <?= csrf_field() ?><?= hidden('token', $token) ?>
  <?= message_html($msg) ?>
  <input type="email" name="email" value="<?= e($r['email']) ?>" autocomplete="username" hidden>
  <label class="field"><span>New password</span><input class="input" type="password" name="password" autocomplete="new-password" minlength="<?= PASSWORD_MIN ?>" required autofocus></label>
  <label class="field"><span>Type it again</span><input class="input" type="password" name="confirm" autocomplete="new-password" minlength="<?= PASSWORD_MIN ?>" required></label>
  <?= submit_btn('Save password', 'Saving…') ?>
</form>
<?php render_auth('New password', (string) ob_get_clean());
