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

/// An animation that writes a link, markup another namespace gives meaning
/// to, and a style that loads from outside the file, however it is spelled.
#[test]
fn links_animated_foreign_markup_and_outside_styles_are_refused() {
    let inside = [
        r#"<animate attributeName="href" to="http://other.example/"/>"#,
        r#"<set attributeName="xlink:href" to="other.svg#a"/>"#,
        r##"<set attributeName=" HREF " to="#a"/>"##,
        r##"<set attributeName="&#104;ref" to="#a"/>"##,
        r#"<animateTransform attributeName='href'/>"#,
        r#"<h:iframe xmlns:h="http://www.w3.org/1999/xhtml"/>"#,
        r#"<div xmlns="http://www.w3.org/1999/xhtml"><img src="x.png"/></div>"#,
        r#"<g xmlns=""><a/></g>"#,
        r#"<m:math xmlns:m="http://www.w3.org/1998/Math/MathML"/>"#,
        "<x:unbound/>",
        r#"<svg:g xmlns:svg="http://www.w3.org/1999/xhtml"/>"#,
        "<style>@import url(other.css);</style>",
        r#"<style>@IMPORT "other.css";</style>"#,
        "<style>@&#105;mport 'other.css';</style>",
        r"<style>@\69 mport 'other.css';</style>",
        "<style><![CDATA[ .a { fill: url(http://other.example/#a) } ]]></style>",
        r#"<rect style="fill: URL( 'other.svg#a' )"/>"#,
        r#"<rect fill="url(other.svg#a)"/>"#,
        r#"<rect filter="u&#x72;l(other.svg#f)"/>"#,
        r"<style>.a { fill: \75 rl(other.svg#a) }</style>",
        r"<style>.a { fill: url(\23 a) } .b { fill: url(\68 ttp://x) }</style>",
        r#"<style>.a { mask-image: image-set("other.png" 1x) }</style>"#,
    ];
    for part in inside {
        let svg =
            format!(r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1">{part}</svg>"#);
        assert_eq!(refused(&svg), Some(IdentityError::LogoUnsafe), "{part}");
    }
    let foreign_root = r#"<svg xmlns="http://www.w3.org/1999/xhtml" viewBox="0 0 1 1"/>"#;
    assert_eq!(refused(foreign_root), Some(IdentityError::LogoUnsafe));
}

/// Paint, filters and animations that stay in the file, SVG under a prefix,
/// and an editor's own attributes are a drawing like any other.
#[test]
fn local_references_and_svg_under_a_prefix_pass() {
    let svg = r##"<svg xmlns="http://www.w3.org/2000/svg" xmlns:s="http://www.w3.org/2000/svg"
  xmlns:xlink="http://www.w3.org/1999/xlink"
  xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" viewBox="0 0 8 4">
  <style>.a { fill: url( "#g" ) } .b { filter: url(#f) }</style>
  <defs><linearGradient id="g"/><filter id="f"/></defs>
  <rect class="a" fill="url(#g)" style="stroke:url('#g')" inkscape:label="Logo"/>
  <s:circle r="1"><animate attributeName="r" to="2" dur="1s"/></s:circle>
  <use xlink:href="#g"/>
</svg>"##;
    assert_eq!(size(svg), Some((8, 4)));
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
