CREATE TABLE IF NOT EXISTS public.audit_trail (
  id             bigserial PRIMARY KEY,
  occurred_at    timestamptz NOT NULL DEFAULT now(),

  actor_user_id  uuid NULL REFERENCES public.users(id),
  actor_username text NULL,

  module         text NOT NULL,     
  entity_key     text NULL,         
  action         text NOT NULL,     
  source         text NOT NULL,    

  before_value   jsonb NULL,
  after_value    jsonb NULL,

  reason         text NULL,
  ip_address     inet NULL,
  user_agent     text NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_trail_time ON public.audit_trail (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_trail_entity ON public.audit_trail (entity_key);
CREATE INDEX IF NOT EXISTS idx_audit_trail_actor ON public.audit_trail (actor_username);
CREATE INDEX IF NOT EXISTS idx_audit_trail_module ON public.audit_trail (module);
