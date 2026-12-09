//! One message for one recipient: plain text and HTML side by side, the
//! recipient alone in `To:`, and the header that lets a mail client offer to
//! stop the mail.

use lettre::message::header::{ContentType, Header, HeaderName, HeaderValue};
use lettre::message::{Mailbox, Message, MultiPart, SinglePart};

/// What every recipient of one send receives: rendered once.
#[derive(Debug, Clone)]
pub struct Content {
    pub subject: String,
    pub text: String,
    pub html: String,
    /// The page in this app where a signed-in recipient stops the mail.
    pub unsubscribe_url: String,
}

#[derive(Clone)]
struct ListUnsubscribe(String);

impl Header for ListUnsubscribe {
    fn name() -> HeaderName {
        HeaderName::new_from_ascii_str("List-Unsubscribe")
    }

    fn parse(value: &str) -> Result<Self, Box<dyn std::error::Error + Send + Sync>> {
        Ok(Self(value.to_owned()))
    }

    fn display(&self) -> HeaderValue {
        HeaderValue::new(Self::name(), self.0.clone())
    }
}

/// `None` when a header refuses what it was given, such as an address with a
/// line break in it; that recipient is counted as refused.
pub fn build(from: &Mailbox, to: Mailbox, content: &Content) -> Option<Message> {
    let alternative = MultiPart::alternative()
        .singlepart(
            SinglePart::builder()
                .header(ContentType::TEXT_PLAIN)
                .body(content.text.clone()),
        )
        .singlepart(
            SinglePart::builder()
                .header(ContentType::TEXT_HTML)
                .body(content.html.clone()),
        );
    Message::builder()
        .from(from.clone())
        .to(to)
        .subject(content.subject.clone())
        .message_id(None)
        .header(ListUnsubscribe(format!("<{}>", content.unsubscribe_url)))
        .multipart(alternative)
        .ok()
}
