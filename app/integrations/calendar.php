<?php
// Google Calendar events, with a Google Meet link when asked. The client gets Google's calendar invite.
// API: https://developers.google.com/calendar/api/v3/reference/events
declare(strict_types=1);

const CAL_EVENTS = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

function cal_range(string $startUtc, int $minutes): array {
  $t = utc_ts($startUtc);
  return ['start' => ['dateTime' => gmdate('Y-m-d\TH:i:s\Z', $t)], 'end' => ['dateTime' => gmdate('Y-m-d\TH:i:s\Z', $t + $minutes * 60)]];
}

function calendar_create(string $title, string $startUtc, int $minutes, ?string $attendeeEmail, string $description, bool $meet): array {
  $body = ['summary' => $title, 'description' => $description] + cal_range($startUtc, $minutes);
  $body['attendees'] = $attendeeEmail ? [['email' => $attendeeEmail]] : [];
  if ($meet) $body['conferenceData'] = ['createRequest' => ['requestId' => random_token(12), 'conferenceSolutionKey' => ['type' => 'hangoutsMeet']]];
  $ev = google_api('google_calendar', 'POST', CAL_EVENTS . '?conferenceDataVersion=1&sendUpdates=' . ($attendeeEmail ? 'all' : 'none'), $body);
  $video = $ev['hangoutLink'] ?? null;
  if (!$video) foreach ($ev['conferenceData']['entryPoints'] ?? [] as $e) if (($e['entryPointType'] ?? '') === 'video') { $video = $e['uri'] ?? null; break; }
  return ['eventId' => $ev['id'] ?? null, 'joinUrl' => $video, 'htmlLink' => $ev['htmlLink'] ?? null];
}

function calendar_update(string $eventId, array $o): void {
  $body = [];
  if (!empty($o['title'])) $body['summary'] = $o['title'];
  if (!empty($o['start'])) $body += cal_range($o['start'], (int) $o['minutes']);
  if (array_key_exists('description', $o)) $body['description'] = (string) $o['description'];
  google_api('google_calendar', 'PATCH', CAL_EVENTS . '/' . rawurlencode($eventId) . '?conferenceDataVersion=1&sendUpdates=' . (!empty($o['attendeeEmail']) ? 'all' : 'none'), $body);
}

function calendar_cancel(string $eventId, bool $notify = true): void {
  try { google_api('google_calendar', 'DELETE', CAL_EVENTS . '/' . rawurlencode($eventId) . '?sendUpdates=' . ($notify ? 'all' : 'none')); }
  catch (ApiError $e) { if ($e->status !== 404 && $e->status !== 410) throw $e; }
}
