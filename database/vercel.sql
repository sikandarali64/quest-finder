-- Additive deployment support. No existing tables or records are changed.
CREATE TABLE IF NOT EXISTS quest_rate_limits (
  bucket CHAR(64) CHARACTER SET ascii PRIMARY KEY,
  hits INT UNSIGNED NOT NULL,
  expires DATETIME(3) NOT NULL,
  INDEX (expires)
);
CREATE TABLE IF NOT EXISTS quest_uploads (
  id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
  user_id INT NOT NULL,
  scope ENUM('listing','proof') NOT NULL,
  mime VARCHAR(20) NOT NULL,
  expected INT UNSIGNED NOT NULL,
  content MEDIUMBLOB NOT NULL,
  expires DATETIME NOT NULL,
  INDEX (expires),
  INDEX (user_id, expires)
);
