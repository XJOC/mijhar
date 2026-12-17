//! Exercise the mounted routes without a listening socket.
mod activation;
mod atomic;
mod channels;
mod helpers;
mod local;
mod pages;
mod stale;

use axum::http::{Method, StatusCode};
use serde_json::{Value, json};

use crate::test_support::call;
use helpers::{Live, role};
