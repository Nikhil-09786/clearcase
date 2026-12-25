-- DEMO RULES ONLY. These day counts and documents are examples, not official
-- requirements of the FBI, the RCMP or any country.
INSERT IGNORE INTO services (id, code, name, typical_days) VALUES
  (1, 'fbi_check', 'FBI background check', 15),
  (2, 'rcmp_check', 'RCMP criminal record check', 20),
  (3, 'apostille', 'Apostille', 25);

INSERT IGNORE INTO requirements (id, service_id, country, doc_type, label, max_age_days, needs_expiry) VALUES
  (1, 1, NULL, 'passport', 'Passport photo page', NULL, TRUE),
  (2, 1, NULL, 'fingerprint_card', 'Fingerprint card', 180, FALSE),
  (3, 1, NULL, 'request_form', 'Signed request form', 90, FALSE),
  (4, 2, NULL, 'passport', 'Passport photo page', NULL, TRUE),
  (5, 2, NULL, 'fingerprint_form', 'Fingerprint form', 180, FALSE),
  (6, 2, NULL, 'second_id', 'Second photo ID', NULL, TRUE),
  (7, 3, NULL, 'source_report', 'Report to be apostilled', 180, FALSE),
  (8, 3, NULL, 'request_form', 'Signed request form', 90, FALSE),
  (9, 3, 'ES', 'source_report', 'Report to be apostilled', 90, FALSE);
