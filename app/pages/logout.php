<?php
// Sign out (POST only, with the form token).
declare(strict_types=1);

if (!is_post()) redirect('/');
check_csrf();
end_session();
redirect('/login?e=signed-out');
