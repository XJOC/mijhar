use std::marker::PhantomData;

use bi_store::models::Project;
use bi_store::repos::permissions::selection::SelectedTable;
use serde::de::{
    MapAccess, SeqAccess, Visitor,
    value::{MapAccessDeserializer, SeqAccessDeserializer},
};
use serde::{Deserialize, Deserializer, Serialize, Serializer};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", try_from = "String")]
pub(super) enum Mode {
    None,
    All,
    Selected,
}

impl TryFrom<String> for Mode {
    type Error = &'static str;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        match value.as_str() {
            "none" => Ok(Self::None),
            "all" => Ok(Self::All),
            "selected" => Ok(Self::Selected),
            _ => Err("invalid field mode"),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(super) enum State {
    Legacy,
    Protected,
    Suspended,
}

// A derived struct accepts positional arrays too. Forward only maps and
// preserve duplicate keys for Serde's field checks.
struct Named<T>(PhantomData<T>);

impl<'de, T: Deserialize<'de>> Visitor<'de> for Named<T> {
    type Value = T;

    fn expecting(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("a JSON object")
    }

    fn visit_map<M: MapAccess<'de>>(self, map: M) -> Result<T, M::Error> {
        T::deserialize(MapAccessDeserializer::new(map))
    }
}

fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(de: D) -> Result<Option<T>, D::Error> {
    T::deserialize(de).map(Some)
}

macro_rules! request {
    ($name:ident { $($field:ident: $ty:ty),+ $(,)? } $(optional { $($opt:ident: $inner:ty),+ $(,)? })?) => {
        #[derive(Clone, Serialize)]
        pub(super) struct $name {
            $(pub(super) $field: $ty,)+
            $($(#[serde(skip_serializing_if = "Option::is_none")]
                pub(super) $opt: Option<$inner>,)+)?
        }

        impl<'de> Deserialize<'de> for $name {
            fn deserialize<D: Deserializer<'de>>(de: D) -> Result<Self, D::Error> {
                #[derive(Deserialize)]
                #[serde(deny_unknown_fields)]
                struct Wire {
                    $($field: $ty,)+
                    $($(#[serde(default, deserialize_with = "present")]
                        $opt: Option<$inner>,)+)?
                }

                let wire = de.deserialize_map(Named::<Wire>(PhantomData))?;
                Ok(Self {
                    $($field: wire.$field,)+
                    $($($opt: wire.$opt,)+)?
                })
            }
        }
    };
}

request!(TableInput { name: String, columns: Vec<String> });
request!(Decision { role_id: i64, mode: Mode } optional {
    builder_only: bool, tables: Vec<TableInput>,
});
request!(Draft { revision: i64, roles: Vec<Decision> });
request!(Preview { revision: i64, roles: Vec<Decision> } optional { next: String });
request!(Confirm {
    revision: i64,
    roles: Vec<Decision>,
    review: String,
    confirm_losses: bool,
});
request!(Revoke {
    revision: i64,
    role_id: i64,
    remove: Remove
});
request!(Suspend { revision: i64 });

#[derive(Clone)]
pub(super) enum Remove {
    All,
    Tables(Vec<TableInput>),
}

impl Serialize for Remove {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        match self {
            Self::All => serializer.serialize_str("all"),
            Self::Tables(tables) => tables.serialize(serializer),
        }
    }
}

impl<'de> Deserialize<'de> for Remove {
    fn deserialize<D: Deserializer<'de>>(de: D) -> Result<Self, D::Error> {
        struct Removal;

        impl<'de> Visitor<'de> for Removal {
            type Value = Remove;

            fn expecting(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                f.write_str("the string 'all' or an array of tables")
            }

            fn visit_str<E: serde::de::Error>(self, value: &str) -> Result<Remove, E> {
                match value {
                    "all" => Ok(Remove::All),
                    _ => Err(E::custom("invalid removal")),
                }
            }

            fn visit_seq<A: SeqAccess<'de>>(self, seq: A) -> Result<Remove, A::Error> {
                Vec::deserialize(SeqAccessDeserializer::new(seq)).map(Remove::Tables)
            }
        }

        de.deserialize_any(Removal)
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub(super) struct Grant {
    pub(super) role_id: i64,
    pub(super) mode: Mode,
    pub(super) builder_only: Option<bool>,
    pub(super) tables: Vec<SelectedTable>,
}

#[derive(Clone, Serialize)]
pub(super) struct RoleState {
    pub(super) id: i64,
    pub(super) name: String,
    pub(super) users: i64,
    pub(super) grant: Grant,
}

#[derive(Clone)]
pub(super) struct Snapshot {
    pub(super) project: Project,
    pub(super) state: State,
    pub(super) revision: i64,
    pub(super) write_revision: i64,
    pub(super) source_revision: i64,
    pub(super) roles: Vec<RoleState>,
}

#[derive(Clone)]
pub(super) struct Catalog {
    pub(super) tables: Vec<SelectedTable>,
    pub(super) fingerprint: [u8; 32],
}

#[derive(Clone)]
pub(super) struct Plan {
    pub(super) before: Snapshot,
    pub(super) after: Vec<Grant>,
    pub(super) fingerprint: [u8; 32],
}

#[derive(Clone, Serialize)]
pub(super) struct ImpactItem {
    pub(super) kind: String,
    pub(super) id: i64,
    pub(super) title: String,
    pub(super) role_id: Option<i64>,
    pub(super) effect: String,
    pub(super) count: i64,
}

#[derive(Clone, Serialize)]
pub(super) struct Impact {
    pub(super) items: Vec<ImpactItem>,
    pub(super) total: usize,
}

#[derive(Clone)]
pub(super) struct Assessment {
    pub(super) impact: Impact,
    pub(super) stamp: [u8; 32],
}

#[cfg(test)]
mod tests;
