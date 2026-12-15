<?php
declare(strict_types=1);
require_once APP . '/clients.php';

$user = require_admin();
if (is_post()) {
  check_csrf();
  [$err, $id] = save_client($_POST);
  if ($err) back('bad', $err);
  flash('good', 'Client added.');
  redirect("/clients/$id");
}
ob_start(); ?>
<main class="page" style="max-width:860px">
  <a href="/clients" class="btn btn--ghost btn--sm" style="margin-bottom:12px"><?= icon('back') ?>Clients</a>
  <section class="panel"><div class="panel__head"><h2>Add a client</h2></div><div class="panel__body"><?= client_form() ?></div></section>
</main>
<?php render('Add client', (string) ob_get_clean(), $user);
