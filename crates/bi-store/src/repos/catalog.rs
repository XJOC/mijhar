//! The authoring catalog stores approved definitions and stable references.
//! Callers check access, the current source and the review in the transaction
//! that commits the change. Derived questions have no executable SQL of their own.

mod derived;
mod metrics;
mod models;
mod types;

pub use derived::{create_derived_in, derived, derived_for_model};
pub use metrics::*;
pub use models::{model, model_for_question, models, save_model_in, stop_model_in};
pub use types::*;

use crate::{StoreError, json_fields};

const MAX_ENTRIES: i64 = 500;

fn encode_definition(value: &impl serde::Serialize) -> Result<String, StoreError> {
    let json = json_fields::encode(value)?;
    if json.len() > 64 * 1024 {
        return Err(StoreError::InvalidInput);
    }
    Ok(json)
}
