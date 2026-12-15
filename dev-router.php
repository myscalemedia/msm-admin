<?php
// Only for testing on a computer with "php -S localhost:8080 dev-router.php". The live server uses .htaccess.
$p = (string) parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
if (preg_match('#^/(app|storage|tests)(/|$)#', $p) || preg_match('#/\.#', $p)) { http_response_code(403); exit('Forbidden'); }
if (preg_match('#^/(assets/.+|sw\.js|robots\.txt)$#', $p) && is_file(__DIR__ . $p)) return false;
require __DIR__ . '/index.php';
