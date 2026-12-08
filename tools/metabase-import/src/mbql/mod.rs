//! Translates a Metabase question built in the query builder (MBQL 5
//! stages) into one SQL text for MySQL and MariaDB, so it moves like any
//! SQL card. The rules are in PROJECT_PLAN.md (the question translator).
//!
//! It refuses instead of guessing: a clause the rules do not list, or a
//! shape it does not know, is a `Refusal` that names it.

mod ast;
mod catalog;
mod read;
mod refusal;
mod write;
