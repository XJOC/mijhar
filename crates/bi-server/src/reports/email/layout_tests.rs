//! How the report message is laid out: rows, notes, escaping, links and the
//! cap.

use super::tests::{card, mail, number, pair, six_cards};
use super::*;
use crate::mail::frame::MAX_HTML_BYTES;
use crate::reports::blocks::{Bars, Table};

#[test]
fn two_numbers_share_a_row_and_an_odd_one_spans_both() {
    let two = render(&mail(vec![
        card("أ", false, number("1", None)),
        card("ب", false, number("2", None)),
    ]));
    assert_eq!(two.html.matches("width=\"50%\" valign=\"top\"").count(), 2);
    let three = render(&mail(vec![
        card("أ", false, number("1", None)),
        card("ب", false, number("2", None)),
        card("ج", false, number("3", None)),
    ]));
    assert_eq!(
        three.html.matches("width=\"50%\" valign=\"top\"").count(),
        2
    );
    assert_eq!(
        three.html.matches("colspan=\"2\" width=\"100%\"").count(),
        1
    );
}

#[test]
fn a_figure_too_long_for_half_a_phone_takes_a_row_of_its_own() {
    let rendered = render(&mail(vec![
        card("أ", false, number("12", None)),
        card("ب", true, number("955158.06", None)),
        card("ج", true, number("412350", None)),
        card("د", false, number("87.4", None)),
    ]));
    let whole = rendered
        .html
        .matches("colspan=\"2\" width=\"100%\"")
        .count();
    let half = rendered
        .html
        .matches("width=\"50%\" valign=\"top\"")
        .count();
    assert_eq!((whole, half), (2, 2));
}

#[test]
fn a_progress_card_shows_its_goal_and_a_gauge_its_ends() {
    let progress = Body::Number(Number {
        value: Some("40".into()),
        previous: None,
        goal: Some("80".into()),
        range: None,
    });
    let gauge = Body::Number(Number {
        value: Some("40".into()),
        previous: None,
        goal: None,
        range: Some(("0".into(), "1000".into())),
    });
    let rendered = render(&mail(vec![
        card("هدف", false, progress),
        card("مقياس", false, gauge),
    ]));
    assert!(
        rendered.html.contains("الهدف: 80") && rendered.html.contains("width=\"50%\" height=\"8\"")
    );
    assert!(rendered.html.contains("المدى: 0 – 1,000"));
    assert!(rendered.text.contains("الهدف: 80") && rendered.text.contains("المدى: 0 – 1,000"));
}

#[test]
fn a_cut_table_says_more_than_and_an_empty_card_says_so() {
    let table = |cut: bool, count: u64, rows: usize, more: bool| Table {
        columns: vec!["a".into()],
        more_columns: more,
        rows: vec![vec!["x".into()]; rows],
        count,
        cut,
        money: vec![false],
    };
    use crate::reports::email::html::table_note;
    assert_eq!(
        table_note(&table(true, 5000, 5, false)).unwrap(),
        "أول 5 صفوف من أكثر من 5,000. الجدول كاملاً في اللوحة"
    );
    assert_eq!(table_note(&table(false, 3, 3, false)), None);
    assert!(
        table_note(&table(false, 3, 3, true))
            .unwrap()
            .contains("أعمدة أخرى")
    );
    let empty = render(&mail(vec![
        card("جدول", false, Body::Table(table(false, 0, 0, false))),
        card(
            "أعمدة",
            false,
            Body::Bars(Bars {
                top: vec![],
                others: None,
            }),
        ),
        card("خط", false, Body::Series(vec![])),
    ]));
    assert_eq!(empty.html.matches("لا صفوف في هذه البطاقة.").count(), 3);
    assert_eq!(empty.text.matches("لا صفوف في هذه البطاقة.").count(), 3);
}

#[test]
fn text_from_the_database_reaches_the_html_as_text() {
    let script = "<script>alert(1)</script>";
    let mut hostile = mail(vec![
        Section::Heading(script.to_owned()),
        card(script, false, number("1", None)),
        card(
            script,
            false,
            Body::Bars(Bars {
                top: vec![pair(script, "5")],
                others: None,
            }),
        ),
        card(
            script,
            false,
            Body::Table(Table {
                columns: vec![script.to_owned()],
                more_columns: false,
                rows: vec![vec![script.to_owned()]],
                count: 1,
                cut: false,
                money: vec![false],
            }),
        ),
    ]);
    hostile.report_name = script.to_owned();
    hostile.project_name = script.to_owned();
    hostile.added_by = script.to_owned();
    hostile.filters = vec![(script.to_owned(), script.to_owned())];
    hostile.open_url = "https://bi.example.com/\"><script>x</script>".to_owned();
    let rendered = render(&hostile);
    assert!(!rendered.html.contains("<script>"), "{}", rendered.html);
    assert!(
        rendered
            .html
            .contains("&lt;script&gt;alert(1)&lt;/script&gt;")
    );
    assert!(!rendered.subject.contains('\n'));
}

#[test]
fn nothing_in_the_html_is_fetched_and_every_link_goes_to_this_server() {
    let html = render(&mail(six_cards())).html;
    for banned in [
        "<img", "src=", "url(", "<link", "@import", "<script", "<iframe",
    ] {
        assert!(!html.contains(banned), "{banned}");
    }
    let links: Vec<&str> = html
        .split("href=\"")
        .skip(1)
        .filter_map(|rest| rest.split('"').next())
        .collect();
    assert!(links.len() >= 3);
    assert!(
        links
            .iter()
            .all(|link| link.starts_with("https://bi.example.com/")),
        "{links:?}"
    );
}

#[test]
fn a_report_of_many_wide_cards_stays_under_the_cap_and_keeps_its_foot() {
    let wide = "ض".repeat(500);
    let cards: Vec<Section> = (0..400)
        .map(|n| {
            card(
                &format!("بطاقة {n}"),
                true,
                Body::Table(Table {
                    columns: vec![wide.clone(); 4],
                    more_columns: true,
                    rows: vec![vec![wide.clone(); 4]; 5],
                    count: 9999,
                    cut: true,
                    money: vec![true; 4],
                }),
            )
        })
        .collect();
    let rendered = render(&mail(cards));
    assert!(
        rendered.html.len() <= MAX_HTML_BYTES,
        "{}",
        rendered.html.len()
    );
    assert!(rendered.html.ends_with("</body></html>"));
    assert!(rendered.html.contains("بقية البطاقات في اللوحة."));
    assert!(rendered.html.contains("أوقف وصوله إليّ"));
    assert!(rendered.text.contains("بقية البطاقات في اللوحة."));
    assert!(
        rendered.text.len() < MAX_HTML_BYTES,
        "{}",
        rendered.text.len()
    );
}
