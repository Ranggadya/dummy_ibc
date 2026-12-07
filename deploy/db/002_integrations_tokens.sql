CREATE TABLE IF NOT EXISTS integration_tokens (
    service_name TEXT PRIMARY KEY,
    refresh_token TEXT NOT NULL,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO integration_tokens (service_name, refresh_token)
VALUES ('batch_reporter', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJleHAiOjE3NjM2MDQ3OTEsInVpZCI6IjA1ZGNhNGNiLWVkNTAtNGJlYy1hZDJhLWMzOTExOGNhNWY1ZSJ9.1U8X6niytlDBdy-Ee_xDBgOqB7sdVnX8VgIf_eiByRY')
ON CONFLICT (service_name) DO NOTHING;
