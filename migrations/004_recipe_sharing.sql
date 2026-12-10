ALTER TABLE recipes ADD COLUMN share_token text;

CREATE UNIQUE INDEX recipes_share_token_key ON recipes (share_token) WHERE share_token IS NOT NULL;

CREATE TABLE recipe_shares (
  recipe_id uuid NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (recipe_id, recipient_id)
);

CREATE INDEX recipe_shares_recipient_created_idx ON recipe_shares (recipient_id, created_at DESC);
