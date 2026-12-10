//! One row for each line of the rules table, on both sides of its limit, and
//! for the order the lines are checked in.

use bi_store::models::QuerySource;
use bi_store::repos::query_logs::GroupKey;
use sqlx::types::chrono::NaiveDateTime;

use super::{Attention, Facts, state};
use crate::dates::plus_seconds;

const TIMEOUT: i64 = 10_000;
const HOUR: i64 = 3_600;

fn now() -> NaiveDateTime {
    plus_seconds(NaiveDateTime::default(), 1_000_000)
}

fn ago(seconds: i64) -> Option<NaiveDateTime> {
    Some(plus_seconds(now(), -seconds))
}

/// A card with twenty quick successful runs.
fn healthy() -> Facts {
    Facts {
        key: GroupKey::Card(1),
        runs: 20,
        errors: 0,
        timeouts: 0,
        ok_runs: 20,
        ok_ms: 20 * 100,
        streak: 0,
        last_failure_at: None,
        last_cut: false,
    }
}

fn failing() -> Facts {
    Facts {
        streak: 3,
        errors: 3,
        ok_runs: 17,
        ok_ms: 17 * 100,
        last_failure_at: ago(60),
        ..healthy()
    }
}

fn timing_out() -> Facts {
    Facts {
        timeouts: 2,
        ok_runs: 18,
        ok_ms: 18 * 100,
        last_failure_at: ago(60),
        ..healthy()
    }
}

fn erroring() -> Facts {
    Facts {
        errors: 3,
        runs: 30,
        ok_runs: 27,
        ok_ms: 27 * 100,
        last_failure_at: ago(HOUR),
        ..healthy()
    }
}

fn slow() -> Facts {
    Facts {
        ok_ms: 20 * TIMEOUT / 2,
        ..healthy()
    }
}

fn cut() -> Facts {
    Facts {
        last_cut: true,
        ..healthy()
    }
}

fn check(cases: impl IntoIterator<Item = (&'static str, Facts, Option<Attention>)>) {
    for (what, facts, expected) in cases {
        assert_eq!(state(&facts, TIMEOUT, now()), expected, "{what}");
    }
}

#[test]
fn failing_and_timing_out_hold_from_their_limits_on() {
    use Attention::*;
    let two_in_a_row = Facts {
        streak: 2,
        errors: 2,
        ..failing()
    };
    let under_a_tenth = Facts {
        runs: 21,
        ..timing_out()
    };
    let one_timeout = Facts {
        runs: 5,
        timeouts: 1,
        ..timing_out()
    };
    check([
        ("nothing wrong", healthy(), None),
        ("three failures in a row", failing(), Some(Failing)),
        ("two in a row", two_in_a_row, None),
        ("two timeouts, a tenth", timing_out(), Some(Timeout)),
        ("under a tenth", under_a_tenth, None),
        ("one timeout", one_timeout, None),
    ]);
}

#[test]
fn errors_count_when_repeated_and_recent() {
    let erred = |last: i64| Facts {
        last_failure_at: ago(last),
        ..erroring()
    };
    let under_a_tenth = Facts {
        runs: 31,
        ..erroring()
    };
    let two_errors = Facts {
        errors: 2,
        runs: 10,
        ..erroring()
    };
    check([
        ("three errors, a tenth", erroring(), Some(Attention::Errors)),
        ("under a tenth", under_a_tenth, None),
        ("two errors", two_errors, None),
        (
            "the last a day ago",
            erred(24 * HOUR),
            Some(Attention::Errors),
        ),
        ("the last over a day ago", erred(24 * HOUR + 1), None),
    ]);
}

#[test]
fn slow_is_half_the_timeout_and_cut_is_the_last_result() {
    let under_half = Facts {
        ok_ms: 20 * TIMEOUT / 2 - 1,
        ..slow()
    };
    let none_ok = Facts {
        ok_runs: 0,
        ok_ms: 0,
        ..healthy()
    };
    check([
        ("average at half the timeout", slow(), Some(Attention::Slow)),
        ("just under half", under_half, None),
        ("no successful run", none_ok, None),
        ("the last result cut", cut(), Some(Attention::Cut)),
    ]);
}

#[test]
fn the_first_rule_that_holds_names_the_group() {
    use Attention::*;
    let everything = Facts {
        runs: 30,
        streak: 3,
        timeouts: 3,
        errors: 3,
        ok_runs: 24,
        ok_ms: 24 * TIMEOUT,
        last_failure_at: ago(60),
        last_cut: true,
        ..healthy()
    };
    let cases = [
        (everything, Failing),
        (
            Facts {
                streak: 0,
                ..everything
            },
            Timeout,
        ),
        (
            Facts {
                streak: 0,
                timeouts: 0,
                ..everything
            },
            Errors,
        ),
        (
            Facts {
                streak: 0,
                timeouts: 0,
                errors: 0,
                ..everything
            },
            Slow,
        ),
        (
            Facts {
                streak: 0,
                timeouts: 0,
                errors: 0,
                ok_ms: 24,
                ..everything
            },
            Cut,
        ),
    ];
    for (facts, expected) in cases {
        assert_eq!(state(&facts, TIMEOUT, now()), Some(expected), "{facts:?}");
    }
}

#[test]
fn editor_runs_never_raise_a_state() {
    for facts in [failing(), timing_out(), erroring(), slow(), cut()] {
        let editor = Facts {
            key: GroupKey::Own(QuerySource::Editor, 1),
            ..facts
        };
        assert_eq!(state(&editor, TIMEOUT, now()), None, "{facts:?}");
    }
}

#[test]
fn only_a_card_is_ever_cut() {
    let others = [
        GroupKey::Own(QuerySource::Explorer, 1),
        GroupKey::Own(QuerySource::Export, 1),
        GroupKey::Deleted(1),
    ];
    for key in others {
        assert_eq!(
            state(&Facts { key, ..cut() }, TIMEOUT, now()),
            None,
            "{key}"
        );
        // The other rules apply to them as to a card.
        for facts in [failing(), timing_out(), erroring(), slow()] {
            let expected = state(&facts, TIMEOUT, now());
            assert_eq!(
                state(&Facts { key, ..facts }, TIMEOUT, now()),
                expected,
                "{key}"
            );
        }
    }
}
