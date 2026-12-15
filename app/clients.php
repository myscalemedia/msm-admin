<?php
// Clients / CRM: the shared form, saving and the status list.
declare(strict_types=1);

function client_fields(array $in): array {
  $s = fn($k, $max = 300) => mb_substr(trim((string) ($in[$k] ?? '')), 0, $max);
  $row = [
    'name' => $s('name', 200), 'email' => mb_strtolower($s('email', 254)) ?: null, 'phone' => $s('phone', 60) ?: null, 'company' => $s('company', 200) ?: null,
    'website' => $s('website', 300) ?: null, 'instagram' => $s('instagram', 200) ?: null, 'service' => $s('service', 200) ?: null, 'budget' => $s('budget', 100) ?: null,
    'status' => isset(CLIENT_STATUS[$in['status'] ?? '']) ? $in['status'] : 'lead', 'notes' => $s('notes', 10000) ?: null,
  ];
  if (isset(SOURCES[$in['source'] ?? ''])) $row['source'] = $in['source'];
  return $row;
}
function client_problem(array $row): ?string {
  if ($row['name'] === '') return "Enter the client's name.";
  if ($row['email'] && !valid_email($row['email'])) return 'That email address does not look right.';
  return null;
}
// Saves a client. Returns [error|null, id].
function save_client(array $in, ?string $id = null): array {
  $row = client_fields($in);
  if ($p = client_problem($row)) return [$p, $id];
  if ($row['email'] && val('SELECT id FROM clients WHERE email = ?' . ($id ? ' AND id <> ?' : ''), $id ? [$row['email'], $id] : [$row['email']])) return ['Another client already has that email address.', $id];
  try {
    if ($id) update('clients', $row, 'id = ?', [$id]);
    else { $id = uuid(); insert('clients', ['id' => $id] + $row + ['source' => 'manual']); }
  } catch (PDOException $e) {
    return [($e->errorInfo[1] ?? 0) == 1062 ? 'Another client already has that email address.' : 'Could not save: ' . $e->getMessage(), $id];
  }
  return [null, $id];
}

function client_form(array $c = []): string {
  $id = $c['id'] ?? '';
  $f = fn($name, $label, $type = 'text', $extra = '') => '<label class="field"><span>' . e($label) . '</span><input class="input" type="' . $type . '" name="' . $name . '" value="' . e($c[$name] ?? '') . '"' . $extra . '></label>';
  return '<form method="post" action="' . e($id ? "/clients/$id" : '/clients/new') . '" class="stack">' . csrf_field() . hidden('do', 'save') . back_field() .
    '<div class="form-grid">' .
    $f('name', 'Name', 'text', ' required maxlength="200"') . $f('company', 'Company or brand', 'text', ' maxlength="200"') .
    $f('email', 'Email', 'email') . $f('phone', 'Phone / WhatsApp', 'tel') .
    $f('website', 'Website', 'text', ' placeholder="yourbrand.com"') . $f('instagram', 'Instagram', 'text', ' placeholder="@brand"') .
    $f('service', 'Service', 'text', ' placeholder="Video editing, ads…"') . $f('budget', 'Budget') .
    '<label class="field"><span>Status</span><select class="select" name="status">' . options(CLIENT_STATUS, $c['status'] ?? 'lead') . '</select></label>' .
    '<label class="field"><span>Came from</span><select class="select" name="source">' . options(['manual' => SOURCES['manual']] + SOURCES, $c['source'] ?? 'manual') . '</select></label>' .
    '<label class="field full"><span>Notes</span><textarea class="textarea" name="notes" placeholder="What they need, how they like to work">' . e($c['notes'] ?? '') . '</textarea></label>' .
    '</div><div class="btn-row">' . submit_btn($id ? 'Save changes' : 'Add client', 'Saving…') . '</div></form>';
}
