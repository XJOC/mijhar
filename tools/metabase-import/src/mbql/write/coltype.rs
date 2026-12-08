//! What kind of values a column holds, from the type names Metabase saves.
//! The kind decides which comparison a condition may make.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum ColType {
    Text,
    Number,
    Bool,
    Date,
    /// A date with a time, with or without a time zone.
    DateTime,
    /// A type the rules do not compare.
    Other,
}

impl ColType {
    pub(crate) fn of(base_type: &str) -> ColType {
        match base_type {
            "type/Text" | "type/MySQLEnum" => ColType::Text,
            "type/BigInteger" | "type/Integer" | "type/Float" | "type/Decimal" => ColType::Number,
            "type/Boolean" => ColType::Bool,
            "type/Date" => ColType::Date,
            "type/DateTime" | "type/DateTimeWithLocalTZ" => ColType::DateTime,
            _ => ColType::Other,
        }
    }

    pub(crate) fn is_temporal(self) -> bool {
        matches!(self, ColType::Date | ColType::DateTime)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_type_the_export_has_maps_to_a_kind() {
        let expected = [
            ("type/BigInteger", ColType::Number),
            ("type/Integer", ColType::Number),
            ("type/Float", ColType::Number),
            ("type/Decimal", ColType::Number),
            ("type/Text", ColType::Text),
            ("type/MySQLEnum", ColType::Text),
            ("type/Boolean", ColType::Bool),
            ("type/Date", ColType::Date),
            ("type/DateTime", ColType::DateTime),
            ("type/DateTimeWithLocalTZ", ColType::DateTime),
            ("type/JSON", ColType::Other),
            ("type/Time", ColType::Other),
        ];
        for (name, kind) in expected {
            assert_eq!(ColType::of(name), kind, "{name}");
        }
    }
}
