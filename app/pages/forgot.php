<?php
// Forgot password: emails a one-hour link. The answer is the same whether or not the email has an account.
// If email cannot be sent: the owner can put a file storage/reset-password.txt with the email inside (Hostinger
// File Manager); the link is then shown here once and the file is removed.
declare(strict_types=1);

if (current_user()) redirect('/settings');
$msg = null;
$direct = null;
if (is_post()) {
  check_csrf();
  $email = mb_strtolower(p('email', 254));
  $msg = ['good', 'If that email has an account, a reset link is on its way. It works for one hour.'];
  $key = 'reset:' . client_ip();
  $recent = (int) val('SELECT COUNT(*) FROM login_attempts WHERE ip = ? AND email = ? AND at > ?', [client_ip(), $key, utc_str(time() - 900)]);
  if (valid_email($email) && $recent < 5) {
    insert('login_attempts', ['ip' => client_ip(), 'email' => $key]);
    $u = row('SELECT id, email FROM admin_users WHERE email = ?', [$email]);
    $file = ROOT . '/storage/reset-password.txt';
    if ($u && is_file($file) && mb_strtolower(trim((string) file_get_contents($file))) === $email) {
      @unlink($file);
      $direct = make_reset_link($u['id']);
      $msg = ['good', 'The recovery file matched. Use this link within an hour:'];
    } elseif ($u) {
      $link = make_reset_link($u['id']);
      try {
        send_email(['to' => $u['email'], 'subject' => 'Reset your password · My Scale Media admin',
          'text' => "Someone asked to reset the password for the My Scale Media admin.\n\nChoose a new password here (works for one hour):\n$link\n\nIf it was not you, ignore this email.",
          'html' => branded_html('Reset your password', ['Someone asked to reset the password for the My Scale Media admin. If it was not you, ignore this email.', 'The link works for one hour.'], [['New password', $link]])]);
      } catch (Throwable $e) { log_error('reset', $e->getMessage()); }
    }
  }
}
ob_start(); ?>
<div class="stack" style="gap:6px">
  <h1>Reset your password</h1>
  <p class="lead">We'll email you a link to choose a new one.</p>
</div>
<form method="post" class="stack">
  <?= csrf_field() ?>
  <?= message_html($msg) ?>
  <?php if ($direct): ?><a class="btn btn--primary" href="<?= e($direct) ?>">Choose a new password</a><?php else: ?>
  <label class="field"><span>Email</span><input class="input" type="email" name="email" autocomplete="username" required autofocus></label>
  <?= submit_btn('Email me a reset link', 'Sending…') ?>
  <?php endif; ?>
  <a href="/login" class="link" style="font-size:14px">Back to sign in</a>
  <details class="mute" style="font-size:13px"><summary style="cursor:pointer">No email arriving?</summary>
    <p style="margin-top:8px">In Hostinger, open File Manager, go to the dashboard's <b>storage</b> folder and create a file named <code>reset-password.txt</code> with your email address inside. Then ask for a reset link here again: it will show on this page.</p>
  </details>
</form>
<?php render_auth('Reset password', (string) ob_get_clean());
