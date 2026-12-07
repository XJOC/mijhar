use thiserror::Error;

/// Every engine failure. Messages stay generic on purpose: the UI shows the
/// translated `code()`, so nothing internal ever reaches the user.
#[derive(Debug, Error, PartialEq, Eq)]
pub enum EngineError {
    #[error("optional blocks cannot be nested")]
    TemplateNestedBlock,
    #[error("optional block is not closed")]
    TemplateUnclosedBlock,
    #[error("variable is not closed")]
    TemplateUnclosedVariable,
    #[error("variable is not defined")]
    TemplateUndefinedVariable,
    #[error("a required variable has no value")]
    TemplateMissingValue,
    #[error("variable takes a single value")]
    TemplateNotMultiple,
    #[error("too many values in a list")]
    TemplateTooManyValues,
    #[error("value is not a number")]
    TemplateInvalidNumber,
    #[error("value is not a date")]
    TemplateInvalidDate,
    #[error("the output limit is too small for the column names")]
    OutputTooSmall,
    #[error("query execution is unavailable")]
    Unavailable,
}

impl EngineError {
    /// Stable code the UI translates (`errors.<code>`). Never built at runtime.
    pub fn code(&self) -> &'static str {
        match self {
            Self::TemplateNestedBlock => "template_nested_block",
            Self::TemplateUnclosedBlock => "template_unclosed_block",
            Self::TemplateUnclosedVariable => "template_unclosed_variable",
            Self::TemplateUndefinedVariable => "template_undefined_variable",
            Self::TemplateMissingValue => "template_missing_value",
            Self::TemplateNotMultiple => "template_not_multiple",
            Self::TemplateTooManyValues => "template_too_many_values",
            Self::TemplateInvalidNumber => "template_invalid_number",
            Self::TemplateInvalidDate => "template_invalid_date",
            Self::OutputTooSmall => "output_too_small",
            Self::Unavailable => "unavailable",
        }
    }
}
