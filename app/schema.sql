-- My Scale Media admin: the whole database (MySQL 5.7+ / MariaDB 10.3+).
-- Safe to run more than once: every table is created only if it is missing.
-- The installer (/install) runs this for you. Times are stored in UTC.

CREATE TABLE IF NOT EXISTS admin_users (
  id CHAR(36) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  email VARCHAR(254) NOT NULL,
  name VARCHAR(200) NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(10) NOT NULL DEFAULT 'admin',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login_at DATETIME NULL,
  UNIQUE KEY admin_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash CHAR(64) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  user_id CHAR(36) CHARACTER SET ascii NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  user_agent VARCHAR(200) NULL,
  ip VARCHAR(45) NULL,
  KEY sessions_user (user_id),
  KEY sessions_expires (expires_at),
  CONSTRAINT sessions_user_fk FOREIGN KEY (user_id) REFERENCES admin_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS password_resets (
  token_hash CHAR(64) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  user_id CHAR(36) CHARACTER SET ascii NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  KEY password_resets_user (user_id),
  CONSTRAINT password_resets_user_fk FOREIGN KEY (user_id) REFERENCES admin_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS login_attempts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  ip VARCHAR(45) NOT NULL,
  email VARCHAR(254) NOT NULL,
  at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY login_attempts_ip (ip, at),
  KEY login_attempts_email (email, at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS app_meta (
  k VARCHAR(64) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  v TEXT NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Keys for Google, Meta, Zoom and email, entered on the Integrations and Settings pages. Secret ones are encrypted.
CREATE TABLE IF NOT EXISTS settings (
  k VARCHAR(64) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  v TEXT NOT NULL,
  is_secret TINYINT(1) NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS clients (
  id CHAR(36) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  email VARCHAR(254) NULL,
  phone VARCHAR(60) NULL,
  company VARCHAR(200) NULL,
  website VARCHAR(300) NULL,
  instagram VARCHAR(200) NULL,
  instagram_id VARCHAR(100) CHARACTER SET ascii NULL,
  facebook_id VARCHAR(100) CHARACTER SET ascii NULL,
  source VARCHAR(20) NOT NULL DEFAULT 'manual',
  status VARCHAR(20) NOT NULL DEFAULT 'lead',
  service VARCHAR(300) NULL,
  budget VARCHAR(100) NULL,
  notes TEXT NULL,
  last_contact_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY clients_email (email),
  UNIQUE KEY clients_instagram_id (instagram_id),
  UNIQUE KEY clients_facebook_id (facebook_id),
  KEY clients_created (created_at),
  KEY clients_last_contact (last_contact_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS client_notes (
  id CHAR(36) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  client_id CHAR(36) CHARACTER SET ascii NOT NULL,
  body TEXT NOT NULL,
  author_email VARCHAR(254) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY client_notes_client (client_id, created_at),
  CONSTRAINT client_notes_client_fk FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Conversations and messages from every channel (gmail, instagram, facebook, website).
CREATE TABLE IF NOT EXISTS conversations (
  id CHAR(36) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  channel VARCHAR(20) CHARACTER SET ascii NOT NULL,
  external_id VARCHAR(255) CHARACTER SET ascii NOT NULL,
  client_id CHAR(36) CHARACTER SET ascii NULL,
  subject VARCHAR(300) NULL,
  contact_name VARCHAR(200) NULL,
  contact_address VARCHAR(300) NULL,
  last_message_at DATETIME NULL,
  preview VARCHAR(200) NULL,
  unread_count INT NOT NULL DEFAULT 0,
  archived TINYINT(1) NOT NULL DEFAULT 0,
  meta TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY conversations_ext (channel, external_id),
  KEY conversations_last (last_message_at),
  KEY conversations_client (client_id),
  CONSTRAINT conversations_client_fk FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS messages (
  id CHAR(36) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  conversation_id CHAR(36) CHARACTER SET ascii NOT NULL,
  channel VARCHAR(20) CHARACTER SET ascii NOT NULL,
  external_id VARCHAR(255) CHARACTER SET ascii NOT NULL,
  direction VARCHAR(3) NOT NULL,
  from_name VARCHAR(200) NULL,
  from_address VARCHAR(300) NULL,
  to_address TEXT NULL,
  subject VARCHAR(500) NULL,
  body_text MEDIUMTEXT NULL,
  body_html MEDIUMTEXT NULL,
  attachments TEXT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  sent_at DATETIME NOT NULL,
  meta TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY messages_ext (channel, external_id),
  KEY messages_conversation (conversation_id, sent_at),
  KEY messages_sent (sent_at),
  KEY messages_unread (channel, direction, is_read),
  CONSTRAINT messages_conversation_fk FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Website form submissions (quote, book, onboard, meeting, contact).
CREATE TABLE IF NOT EXISTS website_inquiries (
  id CHAR(36) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  ref VARCHAR(20) CHARACTER SET ascii NOT NULL,
  form VARCHAR(20) NOT NULL,
  name VARCHAR(200) NOT NULL,
  email VARCHAR(254) NOT NULL,
  phone VARCHAR(60) NULL,
  company VARCHAR(200) NULL,
  website VARCHAR(300) NULL,
  instagram VARCHAR(200) NULL,
  service VARCHAR(300) NULL,
  plan VARCHAR(200) NULL,
  plan_price VARCHAR(60) NULL,
  message TEXT NULL,
  details TEXT NULL,
  meeting_at DATETIME NULL,
  meeting_timezone VARCHAR(60) NULL,
  meeting_platform VARCHAR(60) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'new',
  client_id CHAR(36) CHARACTER SET ascii NULL,
  conversation_id CHAR(36) CHARACTER SET ascii NULL,
  received_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY website_inquiries_ref (ref),
  KEY website_inquiries_received (received_at),
  KEY website_inquiries_status (status),
  CONSTRAINT website_inquiries_client_fk FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL,
  CONSTRAINT website_inquiries_conv_fk FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS meetings (
  id CHAR(36) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  client_id CHAR(36) CHARACTER SET ascii NULL,
  inquiry_id CHAR(36) CHARACTER SET ascii NULL,
  title VARCHAR(200) NOT NULL,
  starts_at DATETIME NULL,
  duration_min INT NOT NULL DEFAULT 30,
  timezone VARCHAR(60) NULL,
  platform VARCHAR(20) NOT NULL DEFAULT 'google_meet',
  join_url VARCHAR(500) NULL,
  calendar_event_id VARCHAR(255) NULL,
  zoom_meeting_id VARCHAR(60) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  attendee_name VARCHAR(200) NULL,
  attendee_email VARCHAR(254) NULL,
  notes TEXT NULL,
  confirmation_sent_at DATETIME NULL,
  followup_sent_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY meetings_starts (starts_at),
  KEY meetings_status (status),
  KEY meetings_client (client_id),
  CONSTRAINT meetings_client_fk FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL,
  CONSTRAINT meetings_inquiry_fk FOREIGN KEY (inquiry_id) REFERENCES website_inquiries(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Every event. "alert" rows also show in the bell (and as browser notifications) until read.
CREATE TABLE IF NOT EXISTS activity (
  id CHAR(36) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  seq BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  kind VARCHAR(30) NOT NULL,
  title VARCHAR(200) NOT NULL,
  body VARCHAR(400) NULL,
  link VARCHAR(300) NULL,
  alert TINYINT(1) NOT NULL DEFAULT 1,
  read_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY activity_seq (seq),
  KEY activity_created (created_at),
  KEY activity_unread (alert, read_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Connected accounts (gmail, google_calendar, zoom, meta) and their encrypted tokens.
CREATE TABLE IF NOT EXISTS integrations (
  provider VARCHAR(20) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  status VARCHAR(20) NOT NULL DEFAULT 'disconnected',
  account_label VARCHAR(300) NULL,
  account_id VARCHAR(100) NULL,
  scopes TEXT NULL,
  settings TEXT NULL,
  connected_at DATETIME NULL,
  last_sync_at DATETIME NULL,
  last_error VARCHAR(300) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS integration_secrets (
  provider VARCHAR(20) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  payload TEXT NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Browser push subscriptions, one row per browser.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint_hash CHAR(64) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  endpoint TEXT NOT NULL,
  user_id CHAR(36) CHARACTER SET ascii NOT NULL,
  p256dh VARCHAR(200) NOT NULL,
  auth VARCHAR(100) NOT NULL,
  user_agent VARCHAR(200) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY push_user (user_id),
  CONSTRAINT push_user_fk FOREIGN KEY (user_id) REFERENCES admin_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO app_meta (k, v) VALUES ('schema_version', '1') ON DUPLICATE KEY UPDATE v = VALUES(v);
