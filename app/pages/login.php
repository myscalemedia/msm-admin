<?php
// Sign in.
declare(strict_types=1);

if (current_user()) redirect('/');
$notes = ['signed-out' => ['good', 'You are signed out.'], 'link' => ['bad', 'That link has expired or was already used. Ask for a new one.'], 'reset' => ['good', 'Password saved. Sign in with the new one.']];
$msg = $notes[g('e')] ?? take_flash();
$email = '';
$next = safe_next($_POST['next'] ?? g('next', 300) ?: '/');
if (is_post()) {
  check_csrf();
  $email = p('email', 254);
  $problem = sign_in($email, (string) ($_POST['password'] ?? ''));
  if ($problem === null) redirect($next);
  $msg = ['bad', $problem];
}
ob_start(); ?>
<div class="stack" style="gap:6px">
  <h1>Sign in</h1>
  <p class="lead">The admin for My Scale Media.</p>
</div>
<form method="post" class="stack" novalidate>
  <?= csrf_field() ?><?= hidden('next', $next) ?>
  <?= message_html($msg) ?>
  <label class="field"><span>Email</span><input class="input" type="email" name="email" autocomplete="username" required value="<?= e($email) ?>" autofocus></label>
  <label class="field"><span>Password</span><input class="input" type="password" name="password" autocomplete="current-password" required></label>
  <?= submit_btn('Sign in', 'Signing in…') ?>
  <a href="/forgot-password" class="link" style="font-size:14px">Forgot your password?</a>
</form>
<?php render_auth('Sign in', (string) ob_get_clean());
