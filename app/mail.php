<?php
// Email to clients and admins (replies, meeting confirmations, follow-ups, password resets).
// Order: the connected Gmail account, then SMTP (for example Gmail with an app password, or a Hostinger mailbox),
// then Resend, then the server's own mail().
declare(strict_types=1);

function mail_clean(string $s): string { return trim(preg_replace('/[\r\n]+/', ' ', $s) ?? ''); }
function mime_word(string $s): string {
  if (preg_match('/^[\x20-\x7e]*$/', $s)) return $s;
  $out = [];
  foreach (mb_str_split($s, 30) as $chunk) $out[] = '=?UTF-8?B?' . base64_encode($chunk) . '?=';
  return implode("\r\n ", $out);
}
// "Name <a@b.c>" with the name encoded when it is not plain ASCII.
function mime_address(string $s): string {
  $a = parse_address(mail_clean($s));
  if ($a['name'] === '' || $a['name'] === $a['address']) return $a['address'];
  $name = preg_match('/^[\x20-\x7e]*$/', $a['name']) ? '"' . addcslashes($a['name'], '"\\') . '"' : mime_word($a['name']);
  return "$name <{$a['address']}>";
}
function mime_b64(string $bin): string { return rtrim(chunk_split(base64_encode($bin), 76, "\r\n")); }

// Builds a whole RFC 5322 message. $m: from, to, subject, text, html, inReplyTo, references, attachments [name, type, data].
function build_mime(array $m): string {
  $host = parse_url(base_url(), PHP_URL_HOST) ?: 'localhost';
  $head = ['From: ' . mime_address((string) $m['from']), 'To: ' . mime_address((string) $m['to']), 'Subject: ' . mime_word(mail_clean((string) $m['subject'])), 'MIME-Version: 1.0', 'Date: ' . gmdate('D, d M Y H:i:s') . ' +0000', 'Message-ID: <' . bin2hex(random_bytes(12)) . '@' . $host . '>'];
  if (!empty($m['inReplyTo'])) {
    $head[] = 'In-Reply-To: ' . mail_clean($m['inReplyTo']);
    $head[] = 'References: ' . mail_clean(trim(($m['references'] ?? '') . ' ' . $m['inReplyTo']));
  }
  $textPart = "Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . mime_b64((string) ($m['text'] ?? ''));
  if (!empty($m['html'])) {
    $alt = 'alt_' . bin2hex(random_bytes(8));
    $body = "Content-Type: multipart/alternative; boundary=\"$alt\"\r\n\r\n--$alt\r\n$textPart\r\n--$alt\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . mime_b64($m['html']) . "\r\n--$alt--";
  } else $body = $textPart;
  if (!empty($m['attachments'])) {
    $mix = 'mix_' . bin2hex(random_bytes(8));
    $parts = [];
    foreach ($m['attachments'] as $a) {
      $n = mb_substr(str_replace(['"', '\\'], '_', mail_clean((string) $a['name'])), 0, 150) ?: 'file';
      $disp = preg_match('/^[\x20-\x7e]*$/', $n) ? "filename=\"$n\"" : "filename*=UTF-8''" . rawurlencode($n);
      $type = preg_match('#^[\w.+-]+/[\w.+-]+$#', (string) ($a['type'] ?? '')) ? $a['type'] : 'application/octet-stream';
      $parts[] = "Content-Type: $type; name=\"" . preg_replace('/[^\x20-\x7e]/', '_', $n) . "\"\r\nContent-Disposition: attachment; $disp\r\nContent-Transfer-Encoding: base64\r\n\r\n" . mime_b64($a['data']);
    }
    $body = "Content-Type: multipart/mixed; boundary=\"$mix\"\r\n\r\n--$mix\r\n$body\r\n" . implode('', array_map(fn($p) => "--$mix\r\n$p\r\n", $parts)) . "--$mix--";
  }
  return implode("\r\n", $head) . "\r\n" . $body . "\r\n";
}

function mail_from_address(): string {
  $f = setting('mail_from');
  if ($f !== '') return $f;
  $host = (string) (parse_url(base_url(), PHP_URL_HOST) ?: 'myscalemedia.com');
  $parts = explode('.', $host);
  if (count($parts) > 2) $host = implode('.', array_slice($parts, -2));
  return "My Scale Media <no-reply@$host>";
}

// ---------------------------------------------------------------- SMTP (SSL on 465, STARTTLS on 587)
function smtp_send(array $m): string {
  $host = setting('smtp_host'); $port = (int) (setting('smtp_port') ?: '465'); $user = setting('smtp_user'); $pass = setting('smtp_pass');
  $from = parse_address(setting('mail_from') ?: $user)['address'];
  $to = parse_address((string) $m['to'])['address'];
  $raw = build_mime(array_merge($m, ['from' => setting('mail_from') ?: $user]));
  $ctx = stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true, 'SNI_enabled' => true]]);
  $fp = @stream_socket_client(($port === 465 ? 'ssl://' : 'tcp://') . "$host:$port", $errno, $errstr, 15, STREAM_CLIENT_CONNECT, $ctx);
  if (!$fp) throw new RuntimeException("Could not reach the email server ($errstr).");
  stream_set_timeout($fp, 20);
  $read = function () use ($fp): array {
    $all = '';
    while (($line = fgets($fp, 1024)) !== false) { $all .= $line; if (strlen($line) < 4 || $line[3] !== '-') break; }
    return [(int) substr($all, 0, 3), trim($all)];
  };
  $cmd = function (string $c, array $ok) use ($fp, $read): string {
    fwrite($fp, $c . "\r\n");
    [$code, $text] = $read();
    if (!in_array($code, $ok, true)) throw new RuntimeException('The email server said: ' . mb_substr($text, 0, 200));
    return $text;
  };
  try {
    [$code] = $read();
    if ($code !== 220) throw new RuntimeException('The email server did not greet us.');
    $me = parse_url(base_url(), PHP_URL_HOST) ?: 'localhost';
    $cmd("EHLO $me", [250]);
    if ($port !== 465) {
      $cmd('STARTTLS', [220]);
      if (!stream_socket_enable_crypto($fp, true, STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT)) throw new RuntimeException('Could not start a secure connection.');
      $cmd("EHLO $me", [250]);
    }
    $cmd('AUTH LOGIN', [334]);
    $cmd(base64_encode($user), [334]);
    try { $cmd(base64_encode($pass), [235]); } catch (RuntimeException) { throw new RuntimeException('The email server did not accept the username or password. For Gmail, use an app password.'); }
    $cmd("MAIL FROM:<$from>", [250]);
    $cmd("RCPT TO:<$to>", [250, 251]);
    $cmd('DATA', [354]);
    $data = preg_replace('/^\./m', '..', str_replace(["\r\n", "\r"], ["\n", "\n"], $raw));
    $cmd(str_replace("\n", "\r\n", rtrim($data)) . "\r\n.", [250]);
    try { $cmd('QUIT', [221]); } catch (Throwable) {}
  } finally { fclose($fp); }
  return 'smtp';
}

function resend_send(array $m): string {
  $body = ['from' => setting('mail_from') ?: mail_from_address(), 'to' => [$m['to']], 'subject' => $m['subject'], 'text' => $m['text'] ?? ''];
  if (!empty($m['html'])) $body['html'] = $m['html'];
  if (!empty($m['attachments'])) $body['attachments'] = array_map(fn($a) => ['filename' => $a['name'], 'content' => base64_encode($a['data'])], $m['attachments']);
  $r = http('POST', 'https://api.resend.com/emails', ['headers' => ['Authorization: Bearer ' . setting('resend_api_key')], 'json' => $body, 'timeout' => 15]);
  if ($r['status'] >= 400 || empty($r['json']['id'])) throw new RuntimeException('Email not sent: ' . ($r['json']['message'] ?? $r['status']));
  return (string) $r['json']['id'];
}

function php_mail_send(array $m): string {
  if (!function_exists('mail')) throw new RuntimeException('No way to send email yet: connect Gmail on the Integrations page, or add an email server in Settings.');
  $raw = build_mime(array_merge($m, ['from' => mail_from_address()]));
  [$headers, $body] = explode("\r\n\r\n", $raw, 2) + [1 => ''];
  // mail() takes To and Subject separately and adds them itself.
  $keep = [];
  $subject = '';
  foreach (preg_split("/\r\n(?![ \t])/", $headers) as $h) {
    if (stripos($h, 'To:') === 0) continue;
    if (stripos($h, 'Subject:') === 0) { $subject = trim(substr($h, 8)); continue; }
    $keep[] = $h;
  }
  [$ctHeader, $ctBody] = explode("\r\n\r\n", $body, 2) + [1 => ''];
  $keep[] = $ctHeader;
  $from = parse_address(mail_from_address())['address'];
  if (!@mail(parse_address((string) $m['to'])['address'], $subject, $ctBody, implode("\r\n", $keep), '-f' . $from)) throw new RuntimeException('The server could not send the email. Connect Gmail on the Integrations page, or add an email server in Settings.');
  return 'mail';
}

// Returns ['via' => gmail|smtp|resend|mail, 'id', 'threadId'].
function send_email(array $m): array {
  if (!valid_email(parse_address((string) $m['to'])['address'])) throw new RuntimeException('That email address does not look right.');
  if (gmail_account()) {
    $r = gmail_send($m);
    return ['via' => 'gmail', 'id' => $r['id'] ?? null, 'threadId' => $r['threadId'] ?? null];
  }
  if (config_status()['smtp']) return ['via' => 'smtp', 'id' => smtp_send($m), 'threadId' => null];
  if (config_status()['resend']) return ['via' => 'resend', 'id' => resend_send($m), 'threadId' => null];
  return ['via' => 'mail', 'id' => php_mail_send($m), 'threadId' => null];
}
function email_way(): string {
  if (gmail_account()) return 'Gmail (' . gmail_account() . ')';
  if (config_status()['smtp']) return 'your email server (' . setting('smtp_host') . ')';
  if (config_status()['resend']) return 'Resend';
  return "this server's own mail";
}

// A simple branded email body: a title, paragraphs, and [label, value] rows.
function branded_html(string $title, array $paragraphs, array $rows = []): string {
  $tr = '';
  foreach ($rows as [$k, $v]) {
    $val = preg_match('#^https?://#', (string) $v) ? '<a href="' . e($v) . '" style="color:#096b6d">' . e($v) . '</a>' : nl2br(e($v));
    $tr .= '<tr><td style="padding:8px 14px 8px 0;color:#66655f;vertical-align:top;width:34%">' . e($k) . '</td><td style="padding:8px 0;color:#0c0e0d">' . $val . '</td></tr>';
  }
  $ps = implode('', array_map(fn($p) => '<p style="margin:0 0 12px">' . nl2br(e($p)) . '</p>', $paragraphs));
  return '<!doctype html><html><body style="margin:0;padding:24px 12px;background:#ebe9e4;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif">'
    . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden">'
    . '<tr><td style="padding:20px 26px;background:#0c0e0f;color:#ffffff"><div style="font-size:12px;letter-spacing:.06em;color:#7fd6cc">My Scale Media</div><div style="margin-top:6px;font-size:19px;font-weight:700;line-height:1.3">' . e($title) . '</div></td></tr>'
    . '<tr><td style="padding:18px 26px 6px;font-size:15px;line-height:1.6;color:#0c0e0d">' . $ps . '</td></tr>'
    . ($tr ? '<tr><td style="padding:0 26px 22px"><table role="presentation" width="100%" style="border-collapse:collapse;font-size:14px;line-height:1.5">' . $tr . '</table></td></tr>' : '')
    . '</table></body></html>';
}
