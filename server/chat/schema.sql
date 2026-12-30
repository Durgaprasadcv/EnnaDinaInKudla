-- The shared vocabulary. Safe to run again.
CREATE TABLE IF NOT EXISTS phrases (
  id INTEGER PRIMARY KEY,
  tulu TEXT NOT NULL,
  meaning TEXT NOT NULL,
  bare TEXT NOT NULL UNIQUE, -- tulu|meaning without capitals and end marks: the same Tulu may have several meanings
  approved INTEGER NOT NULL DEFAULT 0,
  at INTEGER NOT NULL,
  builtin TEXT -- for the game's own Tulu (seed.sql): the original as tulu|meaning
);
CREATE TABLE IF NOT EXISTS blocked (word TEXT PRIMARY KEY); -- the owner's additions to src/core/badWords.ts
