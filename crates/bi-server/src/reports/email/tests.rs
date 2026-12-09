use bi_store::repos::reports::{Cadence, Weekdays};
use sqlx::types::chrono::NaiveDateTime;

use super::*;
use crate::mail::frame::MAX_HTML_BYTES;
use crate::reports::blocks::{Bars, Pair, Table};

fn at(text: &str) -> NaiveDateTime {
    NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M:%S").unwrap()
}

fn card(title: &str, money: bool, body: Body) -> Section {
    Section::Card {
        widget_id: 1,
        title: title.to_owned(),
        money,
        body,
    }
}

fn number(value: &str, previous: Option<&str>) -> Body {
    Body::Number(Number {
        value: Some(value.to_owned()),
        previous: previous.map(str::to_owned),
        goal: None,
        range: None,
    })
}

fn pair(label: &str, value: &str) -> Pair {
    Pair {
        label: label.to_owned(),
        value: value.to_owned(),
    }
}

fn mail(sections: Vec<Section>) -> ReportMail {
    ReportMail {
        report_name: "مبيعات الأسبوع".to_owned(),
        project_name: "المتجر".to_owned(),
        dashboard_title: "المبيعات".to_owned(),
        sections,
        filters: vec![("المدينة".to_owned(), "الرياض، جدة".to_owned())],
        dates: vec!["3 ديسمبر".to_owned(), "9 ديسمبر".to_owned()],
        when: ReportTime {
            cadence: Cadence::Weekly,
            weekdays: Weekdays::from_days(&[0]).unwrap(),
            month_day: None,
            hour: 8,
        },
        open_url: "https://bi.example.com/dashboards/7?from=2026-12-03".to_owned(),
        leave_url: "https://bi.example.com/schedules/4/leave".to_owned(),
        added_by: "بدر".to_owned(),
        sent_at: at("2026-12-09 05:00:00"),
        offset: UtcOffset::parse("+03:00").unwrap(),
    }
}

fn six_cards() -> Vec<Section> {
    vec![
        Section::Heading("المبيعات".to_owned()),
        card("الإيرادات", true, number("339614.5", Some("318900"))),
        card("الطلبات", false, number("1204", None)),
        card(
            "المدن",
            false,
            Body::Bars(Bars {
                top: vec![pair("الرياض", "900"), pair("جدة", "300")],
                others: Some(("120".to_owned(), 3)),
            }),
        ),
        card(
            "الأسبوع",
            false,
            Body::Series(vec![pair("السبت", "5"), pair("الأحد", "7")]),
        ),
        card(
            "آخر الطلبات",
            false,
            Body::Table(Table {
                columns: vec!["رقم".to_owned(), "المبلغ".to_owned()],
                more_columns: true,
                rows: vec![vec!["1".to_owned(), "1500".to_owned()]],
                count: 50,
                cut: false,
                money: vec![false, true],
            }),
        ),
        card("الأرباح", true, Body::Failed("query_timeout".to_owned())),
    ]
}

#[test]
fn the_subject_is_the_name_and_the_dates_and_the_preheader_the_first_figure() {
    let rendered = render(&mail(six_cards()));
    assert_eq!(rendered.subject, "مبيعات الأسبوع: 3 ديسمبر – 9 ديسمبر");
    assert_eq!(
        rendered.preheader,
        "الإيرادات 339,614.5 ر.س، أعلى بـ 20,714.5 ر.س من 318,900 ر.س"
    );
    let mut bare = mail(six_cards());
    bare.dates.clear();
    assert_eq!(render(&bare).subject, "مبيعات الأسبوع: 9 ديسمبر");
}

#[test]
fn a_change_is_a_word_and_a_figure_never_a_sign() {
    let up = Number {
        value: Some("12".into()),
        previous: Some("10".into()),
        goal: None,
        range: None,
    };
    let down = Number {
        value: Some("8".into()),
        previous: Some("10".into()),
        ..up.clone()
    };
    let same = Number {
        value: Some("10".into()),
        previous: Some("10.0".into()),
        ..up.clone()
    };
    assert_eq!(change_words(&up, "").unwrap(), "أعلى بـ 2 من 10");
    assert_eq!(change_words(&down, "").unwrap(), "أقل بـ 2 من 10");
    assert_eq!(change_words(&same, "").unwrap(), "دون تغيير من 10.0");
    let none = Number {
        previous: None,
        ..up
    };
    assert_eq!(change_words(&none, ""), None);
    let rendered = render(&mail(vec![card("س", false, Body::Number(down))]));
    for text in [&rendered.preheader, &rendered.text] {
        assert!(
            !text.contains('+') && !text.contains('−') && !text.contains("-2"),
            "{text}"
        );
    }
}

#[test]
fn every_kind_of_card_reaches_the_html_and_the_text() {
    let rendered = render(&mail(six_cards()));
    for want in [
        "339,614.5 ر.س",
        "1,204",
        "الرياض",
        "أخرى (3)",
        "الأحد",
        "1,500 ر.س",
        "أول 1 صفوف من 50، وفي اللوحة أعمدة أخرى. الجدول كاملاً في اللوحة",
        "تعذّرت وقت الإرسال",
        "استغرق استعلامها أكثر من الوقت المسموح، فلم تُضمَّن أرقامها.",
        "افتحها في اللوحة",
        "افتح اللوحة بهذه الأرقام",
        "المدينة: الرياض، جدة",
    ] {
        assert!(rendered.html.contains(want), "{want}");
    }
    for want in [
        "339,614.5 ر.س",
        "الرياض: 900",
        "أخرى (3): 120",
        "الأحد: 7",
        "تعذّرت وقت الإرسال",
    ] {
        assert!(rendered.text.contains(want), "{want}\n{}", rendered.text);
    }
    assert!(!rendered.text.contains('<') && !rendered.text.contains("style="));
}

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

#[test]
fn the_schedule_is_said_in_the_second_person() {
    let line = |cadence, days: &[i64], month_day, hour| {
        schedule_line(ReportTime {
            cadence,
            weekdays: Weekdays::from_days(days).unwrap(),
            month_day,
            hour,
        })
    };
    assert_eq!(
        line(Cadence::Weekly, &[0], None, 8),
        "يصلك كل أسبوع يوم الأحد الساعة 8:00 ص"
    );
    assert_eq!(
        line(Cadence::Daily, &[0, 1, 2], None, 17),
        "يصلك أيام الأحد، الاثنين، الثلاثاء الساعة 5:00 م"
    );
    assert_eq!(
        line(Cadence::Daily, &[0, 1, 2, 3, 4, 5, 6], None, 0),
        "يصلك كل يوم الساعة 12:00 ص"
    );
    assert_eq!(
        line(Cadence::Monthly, &[], Some(15), 9),
        "يصلك في اليوم 15 من كل شهر الساعة 9:00 ص"
    );
    assert_eq!(
        line(Cadence::Monthly, &[], Some(-1), 9),
        "يصلك في آخر يوم من كل شهر الساعة 9:00 ص"
    );
}

#[test]
fn the_foot_says_when_it_was_made_and_by_whom_it_was_added() {
    let rendered = render(&mail(six_cards()));
    assert!(
        rendered
            .html
            .contains("أُعدّ 9 ديسمبر الساعة 8:00 ص من مشروع «المتجر». بواسطة مجهر")
    );
    assert!(rendered.html.contains("أضافك إليه بدر."));
    assert!(
        rendered
            .text
            .contains("أوقف وصوله إليّ: https://bi.example.com/schedules/4/leave")
    );
}
