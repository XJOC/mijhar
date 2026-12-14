//! Read just the identifiers, labels and grid needed for an existing board.
//! A dashboard response may also contain queries. None leave this reader.

use reqwest::Url;
use serde::Deserialize;

use super::{FetchError, MAX_CARDS, MAX_DASHBOARDS, Metabase, Secret, one, stream, within};
use crate::convert;

pub const BOARD_LIMIT: usize = MAX_DASHBOARDS;

pub struct Source {
    client: Metabase,
    dashboard: Option<i64>,
}

fn address(input: &str) -> Result<(Url, Option<i64>), FetchError> {
    let mut url = Url::parse(input.trim()).map_err(|_| FetchError::Address)?;
    if url.scheme() != "https" || !url.username().is_empty() || url.password().is_some() {
        return Err(FetchError::Address);
    }
    url.set_query(None);
    url.set_fragment(None);
    let path = url.path().trim_end_matches('/');
    let Some((base, slug)) = path.rsplit_once("/dashboard/") else {
        return Ok((url, None));
    };
    let id = slug
        .split('-')
        .next()
        .and_then(|part| part.parse::<i64>().ok())
        .filter(|id| *id > 0 && !slug.contains('/'))
        .ok_or(FetchError::Address)?;
    let base = base.to_owned();
    url.set_path(&base);
    Ok((url, Some(id)))
}

impl Source {
    pub fn new(url: &str, key: String) -> Result<Self, FetchError> {
        if !key.trim().starts_with("mb_") || !(4..=512).contains(&key.trim().len()) {
            return Err(FetchError::Secret);
        }
        let (url, dashboard) = address(url)?;
        let client = Metabase::new(url.as_str(), Secret::new(key))?;
        Ok(Self { client, dashboard })
    }

    pub fn dashboard_id(&self) -> Option<i64> {
        self.dashboard
    }

    pub async fn list(&self) -> Result<Vec<(i64, String)>, FetchError> {
        let response = self.client.get("dashboard").await?;
        stream::list(response, "dashboard", Vec::new(), |list, value| {
            if value["archived"].as_bool() == Some(true) {
                return Ok(());
            }
            let id = value["id"]
                .as_i64()
                .filter(|n| *n > 0)
                .ok_or_else(invalid)?;
            let name = value["name"].as_str().ok_or_else(invalid)?;
            within(name.len(), 1024, "bytes in a dashboard name")?;
            list.push((id, name.to_owned()));
            within(list.len(), BOARD_LIMIT, "dashboards")
        })
        .await
    }

    pub async fn read(&self, id: i64) -> Result<Board, FetchError> {
        let value = one(&self.client, &format!("dashboard/{id}")).await?;
        let board: Board = serde_json::from_value(value).map_err(|_| invalid())?;
        if board.id != id || board.archived {
            return Err(invalid());
        }
        within(board.dashcards.len(), MAX_CARDS, "cards on a dashboard")?;
        Ok(board)
    }
}

fn invalid() -> FetchError {
    FetchError::Shape {
        path: "dashboard".to_owned(),
        source: super::Shape("invalid dashboard layout".to_owned()),
    }
}

#[derive(Deserialize)]
pub struct Board {
    pub id: i64,
    pub name: String,
    #[serde(default)]
    pub archived: bool,
    #[serde(default)]
    pub tabs: Vec<Tab>,
    #[serde(alias = "ordered_cards")]
    pub dashcards: Vec<Card>,
}

#[derive(Deserialize)]
pub struct Tab {
    pub id: i64,
    pub name: String,
}

#[derive(Deserialize)]
pub struct Card {
    pub dashboard_tab_id: Option<i64>,
    pub row: i64,
    pub col: i64,
    #[serde(alias = "sizeX")]
    pub size_x: i64,
    #[serde(alias = "sizeY")]
    pub size_y: i64,
    card_id: Option<i64>,
    card: Option<Question>,
    visualization_settings: Option<Settings>,
}

#[derive(Deserialize)]
struct Question {
    display: Option<String>,
    name: Option<String>,
}

#[derive(Deserialize)]
struct Settings {
    text: Option<String>,
    virtual_card: Option<Virtual>,
}

#[derive(Deserialize)]
struct Virtual {
    display: Option<String>,
}

#[derive(Clone, Copy, Eq, PartialEq, Hash, Deserialize, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    Question,
    Heading,
    Text,
}

impl Card {
    pub fn from_grid(row: i64, col: i64, size_x: i64, size_y: i64) -> Self {
        Self {
            dashboard_tab_id: None,
            row,
            col,
            size_x,
            size_y,
            card_id: None,
            card: None,
            visualization_settings: None,
        }
    }

    pub fn label(&self) -> Option<(Kind, &str)> {
        if self.card_id.is_some() {
            return Some((Kind::Question, self.card.as_ref()?.name.as_deref()?.trim()));
        }
        let settings = self.visualization_settings.as_ref()?;
        let kind = match settings.virtual_card.as_ref()?.display.as_deref()? {
            "heading" => Kind::Heading,
            "text" => Kind::Text,
            _ => return None,
        };
        Some((kind, settings.text.as_deref()?.trim()))
    }

    pub fn chart_type(&self) -> Option<bi_store::models::ChartType> {
        crate::charts::chart_type(self.card.as_ref()?.display.as_deref()?)
    }

    pub fn height(&self) -> i64 {
        convert::height(self.size_y)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dashboard_links_keep_the_installation_path_and_drop_filters() {
        let (base, id) =
            address("https://example.org/bi/dashboard/82-sales?year=2025#tab").unwrap();
        assert_eq!(base.as_str(), "https://example.org/bi");
        assert_eq!(id, Some(82));
        assert_eq!(address("https://example.org/bi/").unwrap().1, None);
        for bad in [
            "http://example.org",
            "https://u@example.org",
            "https://example.org/dashboard/0",
            "https://example.org/dashboard/sample",
        ] {
            assert!(address(bad).is_err());
        }
        assert!(Source::new("https://example.org", "session".to_owned()).is_err());
    }

    #[test]
    fn older_grid_names_and_virtual_cards_are_read() {
        let board: Board = serde_json::from_str(
            r#"{"id":1,"name":"A","ordered_cards":[
            {"col":0,"row":0,"sizeX":24,"sizeY":2,"card":{},
             "visualization_settings":{"virtual_card":{"display":"heading"},"text":" Total "}}]}"#,
        )
        .unwrap();
        let card = &board.dashcards[0];
        assert!(card.label() == Some((Kind::Heading, "Total")));
        assert_eq!(card.size_x, 24);
        assert_eq!(card.height(), 1);
    }
}
