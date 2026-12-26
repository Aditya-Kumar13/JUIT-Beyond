ALTER TABLE alumni ADD COLUMN juit_degree_level TEXT NOT NULL DEFAULT 'Needs Review'
  CHECK (juit_degree_level IN ('BTech','MTech','PhD','Not Applicable','Needs Review'));
