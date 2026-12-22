CREATE TABLE matches (
  code TEXT PRIMARY KEY,
  pool TEXT NOT NULL,
  seats INTEGER NOT NULL,
  touched INTEGER NOT NULL,
  revision INTEGER NOT NULL,
  state TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX queues ON matches (pool, touched);
--> statement-breakpoint
CREATE TABLE inputs (
  ticket TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  player INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  frames TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX arrivals ON inputs (code, updated);
