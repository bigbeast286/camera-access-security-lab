-- Camera Access Security Lab - local activity log schema.
-- Only text ever goes in here: no images, no audio, no video, no device data.

CREATE TABLE IF NOT EXISTS activity_logs (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    ts      TEXT NOT NULL,              -- UTC ISO-8601 timestamp
    event   TEXT NOT NULL,              -- one of the allow-listed event codes
    detail  TEXT NOT NULL DEFAULT ''    -- short plain-text description (<=160 chars)
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_ts ON activity_logs (ts);
