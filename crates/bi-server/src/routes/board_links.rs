//! A board link names fields, never a URL or a grant. The same saved mapping
//! must still fit both live boards when a card is shown and when it is used.

mod access;
#[cfg(test)]
#[cfg(feature = "live-db")]
mod live;
mod open;
#[cfg(test)]
mod tests;

use std::collections::HashSet;

use bi_engine::template;
use bi_store::filter_defaults::MAX_DEFAULT_VALUES;
use bi_store::json_fields::{BoardLink, DashboardFilter, FilterKind};

use crate::error::AppError;
use crate::query::filters;
use crate::routes::input::{not_blank, require};
use access::destination;
pub(super) use access::{Links, check_save};
pub(super) use open::open;

fn mapping(
    link: &BoardLink,
    source: &[DashboardFilter],
    target: &[DashboardFilter],
) -> Result<(), AppError> {
    require(filters::names_are_valid(source) && filters::names_are_valid(target))?;
    // A mark is one raw cell. It does not need a filter on the source board.
    destination_field(link, target, &link.target)?;
    for pair in &link.filters {
        let from = source
            .iter()
            .find(|f| f.name == pair.source)
            .ok_or(AppError::InvalidInput)?;
        let to = destination_field(link, target, &pair.target)?;
        require(from.kind == to.kind && from.multiple == to.multiple)?;
        check_values(from)?;
        require(to.accepts_defaults(&from.default_values))?;
        if !from.allowed_values.is_empty() && !to.allowed_values.is_empty() {
            let allowed: HashSet<_> = to.allowed_values.iter().collect();
            require(
                from.allowed_values
                    .iter()
                    .all(|value| allowed.contains(value)),
            )?;
        }
    }
    Ok(())
}

fn destination_field<'a>(
    link: &BoardLink,
    target: &'a [DashboardFilter],
    name: &str,
) -> Result<&'a DashboardFilter, AppError> {
    let field = target
        .iter()
        .find(|f| f.name == name)
        .ok_or(AppError::InvalidInput)?;
    // A child cannot be applied on arrival without a parent selection.
    if let Some(parent) = &field.depends_on {
        let parent = target
            .iter()
            .find(|f| f.name == *parent && f.name != field.name)
            .ok_or(AppError::InvalidInput)?;
        require(
            parent.name == link.target
                || link.filters.iter().any(|pair| pair.target == parent.name)
                || (!parent.default_values.is_empty()
                    && parent.accepts_defaults(&parent.default_values)),
        )?;
    }
    check_values(field)?;
    Ok(field)
}

// Static options are alternatives, not one simultaneous selection. Dynamic
// membership needs the actual user's applied values and is checked on open.
fn check_values(field: &DashboardFilter) -> Result<(), AppError> {
    let single = std::slice::from_ref(field);
    require(
        filters::values_queries_are_valid(single)
            && field.accepts_defaults(&field.default_values)
            && field
                .allowed_values
                .iter()
                .all(|value| not_blank(value) && !value.starts_with('@')),
    )?;
    if field.kind != FilterKind::Text && !field.allowed_values.is_empty() {
        let mut var = filters::without_values(single)
            .next()
            .ok_or(AppError::InvalidInput)?;
        var.name = "value";
        var.multiple = true;
        for chunk in field.allowed_values.chunks(MAX_DEFAULT_VALUES) {
            var.values = chunk;
            template::render("{{value}}", std::slice::from_ref(&var))
                .map_err(|_| AppError::InvalidInput)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod mapping_tests {
    use bi_store::json_fields::BoardLinkFilter;

    use super::*;
    use crate::test_support::fixtures;

    fn link() -> BoardLink {
        BoardLink {
            dashboard_id: 2,
            column: "city".into(),
            target: "delivery".into(),
            filters: Vec::new(),
        }
    }

    #[test]
    fn static_options_are_checked_even_after_the_first_batch() {
        let mut delivery = fixtures::text_filter("delivery");
        delivery.kind = FilterKind::Number;
        delivery.multiple = false;
        delivery.allowed_values = (0..=MAX_DEFAULT_VALUES).map(|i| i.to_string()).collect();
        let check = |field: &DashboardFilter| mapping(&link(), &[], std::slice::from_ref(field));
        check(&delivery).unwrap();
        for value in [" ", "NaN", "1e999", "@month:1"] {
            delivery.allowed_values.push(value.into());
            assert!(check(&delivery).is_err());
            delivery.allowed_values.pop();
        }
    }

    #[test]
    fn a_source_default_cannot_bypass_a_fixed_destination_list() {
        let mut link = link();
        link.filters.push(BoardLinkFilter {
            source: "ordered".into(),
            target: "purchased".into(),
        });
        let mut from = fixtures::text_filter("ordered");
        from.default_values.push("Nov".into());
        let mut to = fixtures::text_filter("purchased");
        to.allowed_values.push("Oct".into());
        let target = [fixtures::text_filter("delivery"), to];
        assert!(mapping(&link, &[from], &target).is_err());
    }

    #[test]
    fn a_child_target_requires_a_mapped_parent_or_its_default() {
        let mut city = fixtures::values_filter("delivery", 1, "SELECT city FROM places");
        let mut region = fixtures::values_filter("region", 1, "SELECT region FROM places");
        city.multiple = false;
        city.depends_on = Some(region.name.clone());
        region.multiple = false;
        let mut target = [city, region];
        assert!(mapping(&link(), &[], &target).is_err());
        target[1].default_values.push("West".into());
        mapping(&link(), &[], &target).unwrap();
    }
}
