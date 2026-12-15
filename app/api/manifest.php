<?php
declare(strict_types=1);
header('Content-Type: application/manifest+json; charset=utf-8');
header('Cache-Control: public, max-age=86400');
echo json_encode([
  'name' => 'My Scale Media Admin', 'short_name' => 'MSM Admin', 'start_url' => '/', 'scope' => '/', 'display' => 'standalone',
  'background_color' => '#0c0e0f', 'theme_color' => '#0c0e0f',
  'icons' => [['src' => '/assets/icon-192.png', 'sizes' => '192x192', 'type' => 'image/png'], ['src' => '/assets/apple-touch-icon.png', 'sizes' => '180x180', 'type' => 'image/png']],
], JSON_UNESCAPED_SLASHES);
