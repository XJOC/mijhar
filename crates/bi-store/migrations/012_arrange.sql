-- A card's place on the four-column grid. Both are NULL until an admin first
-- arranges its tab, which keeps today's flow by position. The rules that tie
-- the two together, and one card to another, are `repos::arrangement`'s.
ALTER TABLE widgets ADD COLUMN grid_col INTEGER CHECK (grid_col BETWEEN 1 AND 4);
ALTER TABLE widgets ADD COLUMN grid_row INTEGER CHECK (grid_row BETWEEN 1 AND 10000);
