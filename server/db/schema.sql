CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash CHAR(60) NOT NULL,
  role ENUM('customer','staff','admin') NOT NULL DEFAULT 'customer',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS services (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  typical_days SMALLINT UNSIGNED NOT NULL
);

-- country NULL means the rule applies everywhere.
-- A row with a country replaces the general row for the same doc_type.
CREATE TABLE IF NOT EXISTS requirements (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  service_id INT UNSIGNED NOT NULL,
  country CHAR(2) NULL,
  doc_type VARCHAR(40) NOT NULL,
  label VARCHAR(120) NOT NULL,
  max_age_days SMALLINT UNSIGNED NULL,
  needs_expiry BOOLEAN NOT NULL DEFAULT FALSE,
  FOREIGN KEY (service_id) REFERENCES services(id),
  INDEX idx_requirements_lookup (service_id, country)
);

CREATE TABLE IF NOT EXISTS cases (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  customer_id INT UNSIGNED NOT NULL,
  staff_id INT UNSIGNED NULL,
  service_id INT UNSIGNED NOT NULL,
  applicant_name VARCHAR(120) NOT NULL,
  country CHAR(2) NOT NULL,
  deadline DATE NOT NULL,
  status ENUM('draft','checking','needs_fix','ready','submitted','completed') NOT NULL DEFAULT 'draft',
  submitted_on DATE NULL,
  risk_alerted_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES users(id),
  FOREIGN KEY (staff_id) REFERENCES users(id),
  FOREIGN KEY (service_id) REFERENCES services(id),
  INDEX idx_cases_queue (status, deadline)
);

CREATE TABLE IF NOT EXISTS documents (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  case_id INT UNSIGNED NOT NULL,
  doc_type VARCHAR(40) NOT NULL,
  storage_key CHAR(36) NOT NULL UNIQUE,
  original_name VARCHAR(200) NOT NULL,
  mime_type VARCHAR(60) NOT NULL,
  name_on_doc VARCHAR(120) NOT NULL,
  issue_date DATE NULL,
  expiry_date DATE NULL,
  is_current BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (case_id) REFERENCES cases(id),
  INDEX idx_documents_case (case_id, is_current)
);

CREATE TABLE IF NOT EXISTS check_results (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  document_id INT UNSIGNED NOT NULL,
  rule VARCHAR(40) NOT NULL,
  result ENUM('pass','warning','fail') NOT NULL,
  message VARCHAR(255) NOT NULL,
  FOREIGN KEY (document_id) REFERENCES documents(id)
);

CREATE TABLE IF NOT EXISTS case_events (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  case_id INT UNSIGNED NOT NULL,
  old_status VARCHAR(20) NULL,
  new_status VARCHAR(20) NOT NULL,
  note VARCHAR(500) NULL,
  changed_by INT UNSIGNED NULL,          -- NULL means the system did it
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (case_id) REFERENCES cases(id),
  FOREIGN KEY (changed_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS access_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  document_id INT UNSIGNED NOT NULL,
  action ENUM('upload','view') NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (document_id) REFERENCES documents(id)
);

-- Only a hash of the token is kept, so a leaked database can't be used to reset passwords.
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash CHAR(64) PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  expires_at DATETIME NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
