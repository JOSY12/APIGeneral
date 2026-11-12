-- Clerk can deliver users without an email address. Keep their identity and
-- permissions synchronized without inventing an address. Checkout still requires
-- a contact email; the existing UNIQUE constraint allows multiple NULL values.
ALTER TABLE sena.usuarios ALTER COLUMN email DROP NOT NULL;
