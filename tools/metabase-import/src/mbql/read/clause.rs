//! A clause is `[name, {options}, ...arguments]`. This is the one place that
//! splits it and checks the option keys, so every reader refuses an unknown
//! option the same way.

use serde_json::{Map, Value};

use crate::mbql::refusal::Refusal;

/// Options every clause may carry: its id and the type hints the query
/// builder adds. None of them changes what the SQL means.
const COMMON: [&str; 3] = ["lib/uuid", "base-type", "effective-type"];

pub(super) struct Clause<'a> {
    pub(super) name: &'a str,
    pub(super) opts: &'a Map<String, Value>,
    pub(super) args: &'a [Value],
}

impl<'a> Clause<'a> {
    /// `value` must be an array with the clause name first and an options
    /// object second; the older `["field", 31, null]` forms are refused.
    pub(super) fn parse(value: &'a Value) -> Result<Self, Refusal> {
        let items = value
            .as_array()
            .ok_or_else(|| Refusal::shape("clause", "a list"))?;
        let name = items
            .first()
            .and_then(Value::as_str)
            .ok_or_else(|| Refusal::shape("clause", "a name first"))?;
        let opts = items
            .get(1)
            .and_then(Value::as_object)
            .ok_or_else(|| Refusal::shape(name, "an options object after the name"))?;
        Ok(Clause {
            name,
            opts,
            args: items.get(2..).unwrap_or_default(),
        })
    }

    /// Refuses an option key outside `COMMON` and `extra`.
    pub(super) fn allow(&self, extra: &[&str]) -> Result<(), Refusal> {
        match self
            .opts
            .keys()
            .find(|key| !COMMON.contains(&key.as_str()) && !extra.contains(&key.as_str()))
        {
            Some(key) => Err(Refusal::Option {
                clause: self.name.to_owned(),
                key: key.clone(),
            }),
            None => Ok(()),
        }
    }

    pub(super) fn shape(&self, expected: &'static str) -> Refusal {
        Refusal::shape(self.name, expected)
    }

    /// The arguments when their count is in `min..=max`.
    pub(super) fn args_between(
        &self,
        min: usize,
        max: usize,
        expected: &'static str,
    ) -> Result<&'a [Value], Refusal> {
        if (min..=max).contains(&self.args.len()) {
            Ok(self.args)
        } else {
            Err(self.shape(expected))
        }
    }

    pub(super) fn string_opt(&self, key: &str) -> Result<Option<String>, Refusal> {
        match self.opts.get(key) {
            None => Ok(None),
            Some(Value::String(text)) => Ok(Some(text.clone())),
            Some(_) => Err(self.shape("a text option")),
        }
    }

    pub(super) fn bool_opt(&self, key: &str, default: bool) -> Result<bool, Refusal> {
        match self.opts.get(key) {
            None => Ok(default),
            Some(Value::Bool(flag)) => Ok(*flag),
            Some(_) => Err(self.shape("a true or false option")),
        }
    }
}
