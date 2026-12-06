use std::env::{self, VarError};
use std::net::SocketAddr;

const BIND_ADDR_VAR: &str = "BIND_ADDR";
/// Loopback by default: the server is meant to sit behind a reverse proxy.
const DEFAULT_BIND_ADDR: &str = "127.0.0.1:8080";

#[derive(Debug, thiserror::Error)]
pub enum ConfigError {
    #[error("{BIND_ADDR_VAR} is not a valid socket address")]
    InvalidBindAddr(#[source] std::net::AddrParseError),
    #[error("{BIND_ADDR_VAR} is not valid UTF-8")]
    BindAddrNotUnicode,
}

#[derive(Debug, Clone, Copy)]
pub struct Config {
    pub bind_addr: SocketAddr,
}

impl Config {
    pub fn from_env() -> Result<Self, ConfigError> {
        let bind_addr = match env::var(BIND_ADDR_VAR) {
            Ok(raw) => parse_bind_addr(&raw)?,
            Err(VarError::NotPresent) => parse_bind_addr(DEFAULT_BIND_ADDR)?,
            Err(VarError::NotUnicode(_)) => return Err(ConfigError::BindAddrNotUnicode),
        };
        Ok(Self { bind_addr })
    }
}

fn parse_bind_addr(raw: &str) -> Result<SocketAddr, ConfigError> {
    raw.trim().parse().map_err(ConfigError::InvalidBindAddr)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_bind_addr_is_loopback() {
        let addr = parse_bind_addr(DEFAULT_BIND_ADDR).unwrap();
        assert!(addr.ip().is_loopback());
    }

    #[test]
    fn rejects_an_address_without_a_port() {
        assert!(matches!(
            parse_bind_addr("127.0.0.1"),
            Err(ConfigError::InvalidBindAddr(_))
        ));
    }
}
