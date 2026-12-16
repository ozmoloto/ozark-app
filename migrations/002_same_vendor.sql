-- Links to the same business in another category. These stay separate records.
ALTER TABLE vendors ADD COLUMN IF NOT EXISTS same_vendor_as jsonb NOT NULL DEFAULT '[]'::jsonb;
