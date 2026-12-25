CREATE TABLE IF NOT EXISTS counts (
  project TEXT NOT NULL,
  event TEXT NOT NULL,
  day TEXT NOT NULL,
  attributes TEXT NOT NULL CHECK (json_valid(attributes)),
  total INTEGER NOT NULL CHECK (total > 0),
  PRIMARY KEY (project, day, event, attributes)
) WITHOUT ROWID;
