-- Whether a person's account was made by their first sign-in with the identity
-- provider rather than by an admin, so the admin can see who joined alone.
-- Added on its own: the `user_accounts` view reads `u.*`, so it carries the
-- column with no change, and every account already there stays 0.
ALTER TABLE users ADD COLUMN joined_by_sign_in INTEGER NOT NULL DEFAULT 0
    CHECK (joined_by_sign_in IN (0, 1));
