use bi_store::repos::reports::{Cadence, Weekdays};
use sqlx::types::chrono::NaiveDateTime;

use super::*;
use crate::reports::blocks::{Bars, Pair, Table};

pub(super) fn at(text: &str) -> NaiveDateTime {
    NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M:%S").unwrap()
}

pub(super) fn card(title: &str, money: bool, body: Body) -> Section {
    Section::Card {
        widget_id: 1,
        title: title.to_owned(),
        money,
        body,
    }
}

pub(super) fn number(value: &str, previous: Option<&str>) -> Body {
    Body::Number(Number {
        value: Some(value.to_owned()),
        previous: previous.map(str::to_owned),
        goal: None,
        range: None,
    })
}

pub(super) fn pair(label: &str, value: &str) -> Pair {
    Pair {
        label: label.to_owned(),
        value: value.to_owned(),
    }
}

pub(super) fn mail(sections: Vec<Section>) -> ReportMail {
    ReportMail {
        report_name: "مبيعات الأسبوع".to_owned(),
        project_name: "المتجر".to_owned(),
        amount_unit: " ر.س".to_owned(),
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

pub(super) fn six_cards() -> Vec<Section> {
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

#[test]
fn every_amount_follows_the_organizations_currency() {
    let mut mail = mail(six_cards());
    mail.amount_unit = " USD".to_owned();
    let sent = render(&mail);
    for part in [&sent.html, &sent.text] {
        assert!(part.contains(" USD") && !part.contains("ر.س"), "{part}");
    }
}
