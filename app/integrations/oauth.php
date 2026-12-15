<?php
// The short-lived cookie that carries an OAuth sign-in's state and PKCE verifier between "connect" and "callback".
declare(strict_types=1);

const OAUTH_COOKIE = 'msm_oauth';

function oauth_redirect_uri(string $provider): string { return base_url() . "/api/integrations/$provider/callback"; }

function new_oauth_state(string $provider): array {
  $state = random_token(24);
  [$verifier, $challenge] = pkce_pair();
  set_cookie(OAUTH_COOKIE, seal_json(['provider' => $provider, 'state' => $state, 'verifier' => $verifier, 'exp' => time() + 600]), 600, true, '/api/integrations');
  return ['state' => $state, 'verifier' => $verifier, 'challenge' => $challenge];
}

function read_oauth_state(string $provider, string $state): ?array {
  $c = $_COOKIE[OAUTH_COOKIE] ?? '';
  set_cookie(OAUTH_COOKIE, '', -1, true, '/api/integrations');
  if (!is_string($c) || $c === '') return null;
  try { $s = unseal_json($c); } catch (Throwable) { return null; }
  if (($s['provider'] ?? '') !== $provider || ($s['exp'] ?? 0) < time() || !safe_equal($state, (string) ($s['state'] ?? ''))) return null;
  return $s;
}
