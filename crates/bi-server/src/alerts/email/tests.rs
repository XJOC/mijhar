use super::*;

fn at(text: &str) -> NaiveDateTime {
    NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M:%S").unwrap()
}

fn base() -> AlertMail {
    AlertMail {
        alert_name: "الطلبات الملغاة اليوم فوق 50".to_owned(),
        project_name: "المتجر الإلكتروني".to_owned(),
        dashboard_title: "الطلبات اليومية".to_owned(),
        op: Op::Gt,
        limit: Some("50".to_owned()),
        repeat: Repeat::Once,
        reading: Reading::Number("53".to_owned()),
        previous: Some(Previous {
            value: "48".to_owned(),
            at: at("2026-12-09 15:00:00"),
        }),
        money: false,
        filters: vec![("الفترة".to_owned(), "2026-12-09".to_owned())],
        open_url: "https://bi.example.com/dashboards/4?day=2026-12-09".to_owned(),
        leave_url: "https://bi.example.com/alerts/7/leave".to_owned(),
        added_by: "بدر العمري".to_owned(),
        checked_at: at("2026-12-09 16:00:00"),
        offset: UtcOffset::parse("+03:00").unwrap(),
    }
}

fn sample(rows: usize, count: u64, more: bool) -> Reading {
    Reading::Rows(Sample {
        count,
        more,
        columns: ["id", "name", "total", "city"].map(str::to_owned).to_vec(),
        rows: (0..rows)
            .map(|n| {
                vec![
                    n.to_string(),
                    format!("n{n}"),
                    "9.50".to_owned(),
                    "الرياض".to_owned(),
                ]
            })
            .collect(),
    })
}

#[test]
fn a_number_alert_says_the_figure_the_limit_the_distance_and_the_last_check() {
    let sent = render(&base());
    assert_eq!(
        sent.subject,
        "تنبيه: الطلبات الملغاة اليوم فوق 50، 53 والحد 50"
    );
    assert_eq!(
        sent.preheader,
        "فوق الحد بـ 3 9 ديسمبر الساعة 7:00 م. الفحص السابق 48."
    );
    for part in [&sent.html, &sent.text] {
        assert!(part.contains("تحقق الشرط 9 ديسمبر الساعة 7:00 م"), "{part}");
        assert!(part.contains("الحد: فوق 50"), "{part}");
        assert!(part.contains("فوق الحد بـ 3"), "{part}");
        assert!(part.contains("الفحص السابق: 48 الساعة 6:00 م"), "{part}");
        assert!(
            part.contains("الفترة: 2026-12-09. الرقم محسوب بهذه الفلاتر دائماً."),
            "{part}"
        );
        assert!(part.contains("أضافك إليه بدر العمري"), "{part}");
        assert!(
            part.contains("https://bi.example.com/alerts/7/leave"),
            "{part}"
        );
        assert!(
            part.contains("افتح «الطلبات اليومية» بهذه الفلاتر"),
            "{part}"
        );
        assert!(
            part.contains("من مشروع «المتجر الإلكتروني». بواسطة مجهر"),
            "{part}"
        );
    }
    assert!(sent.html.contains("53"));
    assert!(sent.html.contains("lang=\"ar\" dir=\"rtl\""));
}

#[test]
fn the_distance_is_a_word_never_a_sign() {
    let mut below = base();
    below.op = Op::Lt;
    below.reading = Reading::Number("3".to_owned());
    below.previous = None;
    let sent = render(&below);
    assert!(sent.html.contains("تحت الحد بـ 47"), "{}", sent.html);
    assert!(
        sent.preheader.starts_with("تحت الحد بـ 47"),
        "{}",
        sent.preheader
    );
    assert!(sent.html.contains("الحد: تحت 50"));
    assert!(sent.text.contains("حين ينقص الرقم عن 50"), "{}", sent.text);

    let mut equal = base();
    equal.reading = Reading::Number("50.0".to_owned());
    assert!(render(&equal).html.contains("عند الحد تماماً"));
    for distance in ["53", "50.5", "49", "1000000"] {
        let mut mail = base();
        mail.reading = Reading::Number(distance.to_owned());
        let sent = render(&mail);
        let line = sent
            .text
            .lines()
            .find(|l| l.contains("الحد بـ"))
            .unwrap_or("عند");
        assert!(!line.contains('-') && !line.contains('+'), "{line}");
    }
}

#[test]
fn money_follows_the_figure_and_numbers_are_grouped() {
    let mut mail = base();
    mail.money = true;
    mail.reading = Reading::Number("1234567.50".to_owned());
    mail.limit = Some("1000000".to_owned());
    let sent = render(&mail);
    assert!(sent.html.contains("1,234,567.50 ر.س"), "{}", sent.html);
    assert!(sent.html.contains("الحد: فوق 1,000,000 ر.س"));
    assert!(
        sent.html.contains("فوق الحد بـ 234,567.5 ر.س"),
        "{}",
        sent.html
    );
}

#[test]
fn a_repeating_alert_says_it_repeats() {
    let once = render(&base()).text;
    let mut daily = base();
    daily.repeat = Repeat::Daily;
    let daily = render(&daily).text;
    assert!(once.contains("ولا يتكرر"), "{once}");
    assert!(daily.contains("مرة كل يوم"), "{daily}");
}

#[test]
fn a_table_alert_shows_the_head_of_the_table() {
    let mut mail = base();
    mail.op = Op::Rows;
    mail.limit = None;
    mail.previous = None;
    mail.reading = sample(5, 12, true);
    let sent = render(&mail);
    assert_eq!(
        sent.subject,
        "تنبيه: الطلبات الملغاة اليوم فوق 50، ظهرت صفوف"
    );
    assert!(sent.html.contains("ظهرت صفوف كثيرة"));
    assert!(
        sent.html.contains("أول 5 صفوف. الجدول كاملاً في اللوحة."),
        "{}",
        sent.html
    );
    assert_eq!(
        sent.html.matches("<tr>").count(),
        2 + 1 + 5,
        "{}",
        sent.html
    );
    assert!(sent.html.contains("الرياض"));
    assert!(sent.text.contains("id | name | total | city"));
    assert!(sent.text.contains("حين تظهر صفوف"));

    mail.reading = sample(2, 2, false);
    let two = render(&mail);
    assert!(two.html.contains("ظهرت 2 صفوف"), "{}", two.html);
    assert!(!two.html.contains("الجدول كاملاً"));
    mail.reading = sample(1, 1, false);
    assert!(render(&mail).html.contains("ظهر صف واحد"));
}

#[test]
fn a_script_in_any_value_arrives_as_text() {
    let evil = r#"<script>alert("x")</script><img src=x onerror=1>"#;
    let mut mail = base();
    mail.alert_name = evil.to_owned();
    mail.project_name = evil.to_owned();
    mail.dashboard_title = evil.to_owned();
    mail.added_by = evil.to_owned();
    mail.filters = vec![(evil.to_owned(), evil.to_owned())];
    mail.open_url = format!("https://bi.example.com/d?x={}", "\"><script>1</script>");
    mail.reading = sample(2, 2, false);
    mail.op = Op::Rows;
    mail.limit = None;
    if let Reading::Rows(sample) = &mut mail.reading {
        sample.columns[0] = evil.to_owned();
        sample.rows[0][1] = evil.to_owned();
    }
    let sent = render(&mail);
    for forbidden in ["<script", "<img", "onerror=1>"] {
        assert!(
            !sent.html.contains(forbidden),
            "{forbidden} in {}",
            sent.html
        );
    }
    assert!(sent.html.contains("&lt;script&gt;"));
    // The subject is a header: a mail library encodes it, and it has no line break.
    assert!(!sent.subject.contains('\n'));
}

#[test]
fn nothing_in_the_html_is_fetched_from_anywhere() {
    let mut mail = base();
    mail.reading = sample(5, 5, false);
    mail.op = Op::Rows;
    mail.limit = None;
    for html in [render(&base()).html, render(&mail).html] {
        for fetched in [
            "<img", "<link", "<script", "<iframe", "src=", "url(", "@import", "<video", "<audio",
        ] {
            assert!(!html.contains(fetched), "{fetched}");
        }
        // The only addresses are the two links, both to this server.
        for piece in html.split("href=\"").skip(1) {
            let url = piece.split('"').next().unwrap_or_default();
            assert!(url.starts_with("https://bi.example.com/"), "{url}");
        }
    }
}

#[test]
fn the_html_stays_under_its_cap_even_for_the_widest_table() {
    let wide = "ع".repeat(500);
    let mut mail = base();
    mail.op = Op::Rows;
    mail.limit = None;
    mail.reading = Reading::Rows(Sample {
        count: 5,
        more: true,
        columns: vec![wide.clone(); 4],
        rows: vec![vec![wide; 4]; 5],
    });
    mail.alert_name = "ع".repeat(500);
    let html = render(&mail).html;
    assert!(html.len() < MAX_HTML_BYTES / 4, "{}", html.len());
    assert!(html.ends_with("</html>"));
}

#[test]
fn a_write_past_the_cap_is_dropped_whole() {
    let mut page = Page {
        html: String::new(),
    };
    let piece = "x".repeat(100_000);
    page.push(&piece);
    page.push(&piece);
    page.push(&piece);
    assert_eq!(page.html.len(), 200_000);
    page.push("short");
    assert_eq!(page.html.len(), 200_005);
    page.push(&piece);
    assert_eq!(page.html.len(), 200_005);
}

#[test]
fn the_track_is_a_share_between_one_and_ninety_nine_percent() {
    assert_eq!(fill_percent("53", "50"), 53);
    assert_eq!(fill_percent("100", "50"), 99);
    assert_eq!(fill_percent("0", "50"), 1);
    assert_eq!(fill_percent("-5", "50"), 1);
    assert_eq!(fill_percent("5", "0"), 50);
    assert_eq!(fill_percent("x", "50"), 50);
}
