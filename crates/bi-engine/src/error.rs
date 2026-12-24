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
    #[error("a variable is inside quotes")]
    TemplateVariableInString,
    #[error("the output limit is too small for the column names")]
    OutputTooSmall,
    #[error("query execution is unavailable")]
    Unavailable,
    #[error("query is empty")]
    SqlEmpty,
    #[error("query could not be parsed")]
    SqlUnsupported,
    #[error("query is too long or too complex")]
    SqlTooLong,
    #[error("only one statement is allowed")]
    SqlMultipleStatements,
    #[error("only SELECT queries are allowed")]
    SqlNotSelect,
    #[error("query names another database")]
    SqlForeignDatabase,
    #[error("query calls a forbidden function")]
    SqlForbiddenFunction,
    #[error("SELECT ... INTO is not allowed")]
    SqlInto,
    #[error("locking reads are not allowed")]
    SqlLocking,
    #[error("executable comments and optimizer hints are not allowed")]
    SqlExecutableComment,
    #[error("this kind of project database is not supported yet")]
    SourceKindUnsupported,
    /// The connection URL is missing or malformed. The message never names
    /// the variable or shows the URL: both belong to the server's admin.
    #[error("the project database connection is not configured")]
    SourceNotConfigured,
    #[error("the project database cannot be reached")]
    SourceUnavailable,
    #[error("the database rejected the query")]
    QueryFailed,
    #[error("the query took too long")]
    QueryTimeout,
    #[error("a column value could not be read")]
    ColumnUnreadable,
    /// The workbook could not be written: its folder is full or unwritable,
    /// or the sheet is past what Excel allows.
    #[error("the Excel file could not be written")]
    ExportUnwritable,
    #[error("the project database has too many tables or columns to browse")]
    CatalogTooLarge,
    #[error("the table does not exist")]
    ExplorerUnknownTable,
    #[error("the column does not exist")]
    ExplorerUnknownColumn,
    #[error("the page number or size is out of range")]
    ExplorerInvalidPage,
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
            Self::TemplateVariableInString => "template_variable_in_string",
            Self::OutputTooSmall => "output_too_small",
            Self::Unavailable => "unavailable",
            Self::SqlEmpty => "sql_empty",
            Self::SqlUnsupported => "sql_unsupported",
            Self::SqlTooLong => "sql_too_long",
            Self::SqlMultipleStatements => "sql_multiple_statements",
            Self::SqlNotSelect => "sql_not_select",
            Self::SqlForeignDatabase => "sql_foreign_database",
            Self::SqlForbiddenFunction => "sql_forbidden_function",
            Self::SqlInto => "sql_into",
            Self::SqlLocking => "sql_locking",
            Self::SqlExecutableComment => "sql_executable_comment",
            Self::SourceKindUnsupported => "source_kind_unsupported",
            Self::SourceNotConfigured => "source_not_configured",
            Self::SourceUnavailable => "source_unavailable",
            Self::QueryFailed => "query_failed",
            Self::QueryTimeout => "query_timeout",
            Self::ColumnUnreadable => "column_unreadable",
            Self::ExportUnwritable => "export_unwritable",
            Self::CatalogTooLarge => "catalog_too_large",
            Self::ExplorerUnknownTable => "explorer_unknown_table",
            Self::ExplorerUnknownColumn => "explorer_unknown_column",
            Self::ExplorerInvalidPage => "explorer_invalid_page",
        }
    }
}
