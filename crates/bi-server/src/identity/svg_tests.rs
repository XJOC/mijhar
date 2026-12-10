//! Each thing that refuses an SVG, and the files that must pass.

use super::inspect;
use crate::identity::IdentityError;

const DECLARATION: &str = r#"<?xml version="1.0" encoding="UTF-8"?>"#;

fn refused(svg: &str) -> Option<IdentityError> {
    inspect(svg.as_bytes()).err()
}

fn size(svg: &str) -> Option<(u32, u32)> {
    inspect(svg.as_bytes())
        .ok()
        .map(|file| (file.width, file.height))
}

#[test]
fn anything_active_is_refused() {
    let inside = [
        "<script>alert(1)</script>",
        "<SCRIPT/>",
        "<s:script xmlns:s='http://www.w3.org/2000/svg'/>",
        "<foreignObject><body/></foreignObject>",
        "<x:ForeignObject/>",
        r##"<a href="javascript:alert(1)"/>"##,
        r#"<animate to="JavaScript:alert(1)"/>"#,
        r#"<rect onload="x()"/>"#,
        "<rect fill='red' OnClick = 'x()'/>",
        r#"<rect/onmouseover="x()"/>"#,
        r#"<image href="http://other.example/x.png"/>"#,
        r#"<use xlink:href="other.svg#a"/>"#,
        r#"<image href="data:image/png;base64,AAAA"/>"#,
        r#"<a HREF=//other.example>x</a>"#,
        r#"<a href=" #spaced"/>"#,
    ];
    for part in inside {
        let svg = format!(r#"<svg viewBox="0 0 1 1">{part}</svg>"#);
        assert_eq!(refused(&svg), Some(IdentityError::LogoUnsafe), "{part}");
    }
    let root = r#"<svg viewBox="0 0 1 1" onload="x()"/>"#;
    assert_eq!(refused(root), Some(IdentityError::LogoUnsafe));
}

/// Markup that a plain search for a tag would miss, or that reading comments
/// and declarations loosely would hide.
#[test]
fn nothing_is_hidden_by_the_prolog() {
    let tail = r#"<svg viewBox="0 0 1 1" onload="x()"><!-- --></svg>"#;
    for prolog in [
        r#"<!DOCTYPE svg SYSTEM "<!--">"#,
        r#"<!DOCTYPE svg [ <!NOTATION n SYSTEM "<!--"> ]>"#,
        "<?note <!-- ?>",
    ] {
        let svg = format!("{DECLARATION}{prolog}{tail}");
        assert_eq!(refused(&svg), Some(IdentityError::LogoUnsafe), "{prolog}");
    }
    for prolog in [
        r#"<?xml-stylesheet href="http://other.example/x.css"?>"#,
        r#"<!DOCTYPE svg [<!ENTITY a "&#60;script/>">]>"#,
        r#"<!DOCTYPE svg [<!ATTLIST svg onload CDATA "x()">]>"#,
    ] {
        let svg = format!(r#"{DECLARATION}{prolog}<svg viewBox="0 0 1 1"/>"#);
        assert_eq!(refused(&svg), Some(IdentityError::LogoUnsafe), "{prolog}");
    }
}

#[test]
fn a_drawing_with_its_own_links_comments_and_text_passes() {
    let svg = format!(
        r##"{DECLARATION}
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">
<!-- Made by <a href="http://example.com"> with grid = on -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="64px" height="32">
  <style><![CDATA[ .a {{ fill: red }} <a href="x"> ]]></style>
  <defs><path id="m" d="M0 0h1" opacity="0.5"/></defs>
  <use href="#m"/><use xlink:href='#m'/>
  <text>turn on = off, href="x"</text>
</svg>"##
    );
    assert_eq!(size(&svg), Some((64, 32)));
    let marked = format!("\u{FEFF}{svg}");
    assert_eq!(size(&marked), Some((64, 32)));
}

#[test]
fn the_size_is_the_pixels_named_else_the_view_box() {
    assert_eq!(size(r#"<svg width="236" height="64"/>"#), Some((236, 64)));
    let percent = r#"<svg width="100%" height="100%" viewBox="0 0 236 64"/>"#;
    assert_eq!(size(percent), Some((236, 64)));
    assert_eq!(size(r#"<svg viewBox="-1,-1, 24.4,24.6"/>"#), Some((24, 25)));
    // Under one is still a side.
    assert_eq!(size(r#"<svg viewBox="0 0 0.2 4"/>"#), Some((1, 4)));
}

#[test]
fn a_file_without_a_size_or_that_is_no_svg_is_not_a_logo() {
    for svg in [
        "<svg/>",
        r#"<svg viewBox="0 0 0 10"/>"#,
        r#"<svg viewBox="0 0 10"/>"#,
        r#"<svg width="10em" height="5em"/>"#,
        r#"<svg width="1e9" height="10"/>"#,
        r#"<?xml version="1.0"?><html viewBox="0 0 1 1"/>"#,
        r#"<!-- first --><svg viewBox="0 0 1 1"/>"#,
        r#" <svg viewBox="0 0 1 1"/>"#,
        "plain text",
    ] {
        assert_eq!(refused(svg), Some(IdentityError::LogoType), "{svg}");
    }
}
