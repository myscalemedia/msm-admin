<?php
// Records an event for the activity feed, the bell (when alert) and browser push.
declare(strict_types=1);

function record_activity(string $kind, string $title, ?string $body = null, ?string $link = null, bool $alert = true): void {
  try {
    insert('activity', ['id' => uuid(), 'kind' => mb_substr($kind, 0, 30), 'title' => mb_substr($title, 0, 200), 'body' => $body !== null && $body !== '' ? mb_substr($body, 0, 400) : null, 'link' => $link, 'alert' => (int) $alert]);
  } catch (Throwable $e) { log_error('activity', $e->getMessage()); }
  if ($alert) {
    $payload = ['title' => $title, 'body' => $body ? mb_substr($body, 0, 160) : '', 'link' => $link ?: '/'];
    after_response(fn() => push_to_all($payload));
  }
}
