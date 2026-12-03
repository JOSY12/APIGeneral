-- Dedicated application schema. This migration never alters sena or Fastcheckout.
CREATE SCHEMA misfitgames;
REVOKE ALL ON SCHEMA misfitgames FROM PUBLIC;

CREATE TABLE misfitgames.accounts (
  id text PRIMARY KEY CHECK (id ~ '^user_[A-Za-z0-9_-]{1,128}$'),
  display_name text NOT NULL CHECK (char_length(display_name) <= 40),
  name_customized boolean NOT NULL DEFAULT false,
  email text,
  avatar_url text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','deleting','deleted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deletion_authorized_at timestamptz,
  deleted_at timestamptz,
  CHECK (status = 'deleted' OR char_length(display_name) >= 2),
  CHECK (status NOT IN ('deleting','deleted') OR deletion_authorized_at IS NOT NULL),
  CHECK (status <> 'deleted' OR (email IS NULL AND avatar_url IS NULL AND display_name = '' AND deleted_at IS NOT NULL))
);
CREATE TABLE misfitgames.preferences (
  account_id text PRIMARY KEY REFERENCES misfitgames.accounts(id) ON DELETE CASCADE,
  data jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (jsonb_typeof(data) = 'object'),
  CHECK ((data->>'locale' IN ('es','en')) IS TRUE),
  CHECK ((data->>'theme' IN ('light','dark','system')) IS TRUE),
  CHECK ((data->>'palette' IN ('amber','cyan','graphite','arcade','industrial','contrast','magenta','violet')) IS TRUE),
  CHECK ((jsonb_typeof(data->'notifications') = 'object') IS TRUE),
  CHECK ((data->'notifications' ?& ARRAY['enabled','inApp','email','releases','gameUpdates','studioNews','events','supportReplies','games']) IS TRUE),
  CHECK ((jsonb_typeof(data #> '{notifications,enabled}') = 'boolean') IS TRUE),
  CHECK ((jsonb_typeof(data #> '{notifications,inApp}') = 'boolean') IS TRUE),
  CHECK ((jsonb_typeof(data #> '{notifications,email}') = 'boolean') IS TRUE),
  CHECK ((jsonb_typeof(data #> '{notifications,releases}') = 'boolean') IS TRUE),
  CHECK ((jsonb_typeof(data #> '{notifications,gameUpdates}') = 'boolean') IS TRUE),
  CHECK ((jsonb_typeof(data #> '{notifications,studioNews}') = 'boolean') IS TRUE),
  CHECK ((jsonb_typeof(data #> '{notifications,events}') = 'boolean') IS TRUE),
  CHECK ((jsonb_typeof(data #> '{notifications,supportReplies}') = 'boolean') IS TRUE),
  CHECK ((jsonb_typeof(data #> '{notifications,games}') = 'array') IS TRUE),
  CHECK ((data #> '{notifications,games}' <@ '["stellar-assault","tap-tap-mine"]'::jsonb) IS TRUE)
);
CREATE TABLE misfitgames.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id text NOT NULL REFERENCES misfitgames.accounts(id) ON DELETE CASCADE,
  event_key text NOT NULL CHECK (char_length(event_key) BETWEEN 1 AND 200),
  type text NOT NULL CHECK (type IN ('releases','gameUpdates','studioNews','events','supportReplies')),
  game_id text CHECK (game_id IN ('stellar-assault','tap-tap-mine')),
  title jsonb NOT NULL CHECK (jsonb_typeof(title) = 'object' AND title ?& ARRAY['es','en']),
  body jsonb NOT NULL CHECK (jsonb_typeof(body) = 'object' AND body ?& ARRAY['es','en']),
  href text,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  UNIQUE (account_id,event_key),
  CHECK (href IS NULL OR href ~ '^/(es|en)(/|$)'),
  CHECK (char_length(title->>'es') BETWEEN 1 AND 160 AND char_length(title->>'en') BETWEEN 1 AND 160),
  CHECK (char_length(body->>'es') BETWEEN 1 AND 2000 AND char_length(body->>'en') BETWEEN 1 AND 2000)
);
CREATE INDEX misfit_notifications_cursor ON misfitgames.notifications(account_id,created_at DESC,id DESC);
CREATE INDEX misfit_notifications_unread ON misfitgames.notifications(account_id) WHERE read_at IS NULL;
CREATE TABLE misfitgames.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id text NOT NULL REFERENCES misfitgames.accounts(id) ON DELETE CASCADE,
  game_id text CHECK (game_id IN ('stellar-assault','tap-tap-mine')),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 5 AND 120),
  message text NOT NULL CHECK (char_length(message) BETWEEN 20 AND 5000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','answered','closed')),
  request_key text NOT NULL CHECK (char_length(request_key) BETWEEN 1 AND 200),
  request_hash text NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id,request_key)
);
CREATE INDEX misfit_support_cursor ON misfitgames.support_tickets(account_id,created_at DESC,id DESC);
CREATE TABLE misfitgames.support_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES misfitgames.support_tickets(id) ON DELETE CASCADE,
  message text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 5000),
  from_support boolean NOT NULL,
  author_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX misfit_replies_ticket ON misfitgames.support_replies(ticket_id,created_at,id);
CREATE TABLE misfitgames.request_limits (
  bucket text PRIMARY KEY CHECK (char_length(bucket) <= 150),
  requests integer NOT NULL CHECK (requests > 0),
  resets_at timestamptz NOT NULL
);
CREATE INDEX misfit_request_limits_expiry ON misfitgames.request_limits(resets_at);

DO $$
DECLARE table_name text; role_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['accounts','preferences','notifications','support_tickets','support_replies','request_limits'] LOOP
    EXECUTE format('ALTER TABLE misfitgames.%I ENABLE ROW LEVEL SECURITY',table_name);
  END LOOP;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS(SELECT FROM pg_roles WHERE rolname=role_name) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA misfitgames FROM %I',role_name);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA misfitgames FROM %I',role_name);
    END IF;
  END LOOP;
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA misfitgames FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA misfitgames REVOKE ALL ON TABLES FROM PUBLIC;
