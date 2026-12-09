//! The dashboard as a message links to it: the same filters in the address,
//! so the page opens on the numbers the message shows. Links go to this
//! server and nowhere else.

use bi_store::models::Dashboard;

use super::format::percent;
use crate::query::filters::FilterValues;
use crate::state::AppState;

/// The dashboard's filters that have a value, as the label and the values.
pub fn filter_lines(dashboard: &Dashboard, values: &FilterValues) -> Vec<(String, String)> {
    dashboard
        .filters
        .iter()
        .filter_map(|filter| {
            let given = values.get(&filter.name).filter(|v| !v.is_empty())?;
            Some((filter.label.clone(), given.join("، ")))
        })
        .collect()
}

/// The dashboard with the same filters, as the page reads them from its
/// address.
pub fn dashboard_url(state: &AppState, dashboard: &Dashboard, values: &FilterValues) -> String {
    let mut url = format!("{}dashboards/{}", state.config.public_url, dashboard.id);
    let mut separator = '?';
    for filter in &dashboard.filters {
        for value in values.get(&filter.name).into_iter().flatten() {
            url.push(separator);
            separator = '&';
            url.push_str(&percent(&filter.name));
            url.push('=');
            url.push_str(&percent(value));
        }
    }
    url
}
