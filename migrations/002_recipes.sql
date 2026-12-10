CREATE TABLE categories (
  slug text PRIMARY KEY,
  label text NOT NULL,
  position integer NOT NULL UNIQUE
);

INSERT INTO categories (slug, label, position) VALUES
  ('drinks', 'Drinks', 1),
  ('pastry', 'Pastry', 2),
  ('viennoiserie', 'Viennoiserie', 3),
  ('meal', 'Meal', 4),
  ('starter', 'Starter', 5),
  ('dessert', 'Dessert', 6),
  ('bread', 'Bread', 7),
  ('sauce', 'Sauce', 8),
  ('snack', 'Snack', 9),
  ('other', 'Other', 10);

CREATE TABLE recipes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  category_slug text NOT NULL REFERENCES categories (slug),
  title text NOT NULL,
  servings integer CHECK (servings IS NULL OR servings > 0),
  prep_time_minutes integer CHECK (prep_time_minutes IS NULL OR prep_time_minutes >= 0),
  ingredients jsonb NOT NULL,
  steps jsonb NOT NULL,
  image_path text,
  source_url text,
  visibility text NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX recipes_owner_created_idx ON recipes (owner_id, created_at DESC);
CREATE INDEX recipes_public_created_idx ON recipes (created_at DESC) WHERE visibility = 'public';
