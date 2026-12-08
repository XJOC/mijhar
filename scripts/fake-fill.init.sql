-- Run once, when scripts/fake-fill.compose.yml creates its volume. The grants
-- come per database (docs/deploy/local-trial.md), so `reader` never sees the
-- server's own `mysql` schema.
CREATE USER 'reader'@'%' IDENTIFIED BY 'reader';
