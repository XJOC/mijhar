//! The core client discards provider-specific claims. Keep the hosted domain
//! in the same verified ID token as the email and subject.

use openidconnect::core::{
    CoreAuthDisplay, CoreAuthPrompt, CoreErrorResponseType, CoreGenderClaim, CoreJsonWebKey,
    CoreJweContentEncryptionAlgorithm, CoreJwsSigningAlgorithm, CoreRevocableToken,
    CoreRevocationErrorResponse, CoreTokenIntrospectionResponse, CoreTokenType,
};
use openidconnect::{
    AdditionalClaims, EmptyExtraTokenFields, EndpointMaybeSet, EndpointNotSet, EndpointSet,
    IdTokenClaims, IdTokenFields, StandardErrorResponse, StandardTokenResponse,
};
use serde::{Deserialize, Serialize};

use crate::auth::identity::Identity;

#[derive(Clone, Debug, Deserialize, Serialize)]
pub(super) struct ProviderClaims {
    hd: Option<String>,
}

impl AdditionalClaims for ProviderClaims {}

type TokenFields = IdTokenFields<
    ProviderClaims,
    EmptyExtraTokenFields,
    CoreGenderClaim,
    CoreJweContentEncryptionAlgorithm,
    CoreJwsSigningAlgorithm,
>;

pub(super) type Client = openidconnect::Client<
    ProviderClaims,
    CoreAuthDisplay,
    CoreGenderClaim,
    CoreJweContentEncryptionAlgorithm,
    CoreJsonWebKey,
    CoreAuthPrompt,
    StandardErrorResponse<CoreErrorResponseType>,
    StandardTokenResponse<TokenFields, CoreTokenType>,
    CoreTokenIntrospectionResponse,
    CoreRevocableToken,
    CoreRevocationErrorResponse,
    EndpointSet,
    EndpointNotSet,
    EndpointNotSet,
    EndpointNotSet,
    EndpointMaybeSet,
    EndpointMaybeSet,
>;

pub(super) fn identity(claims: &IdTokenClaims<ProviderClaims, CoreGenderClaim>) -> Identity {
    Identity {
        issuer: claims.issuer().to_string(),
        subject: claims.subject().to_string(),
        email: claims.email().map(|email| email.to_string()),
        email_verified: claims.email_verified(),
        hosted_domain: claims.additional_claims().hd.clone(),
        name: claims
            .name()
            .and_then(|name| name.get(None))
            .map(|name| name.as_str().to_owned()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_library_keeps_the_hosted_domain_separate_from_the_email() {
        let mut fields = serde_json::json!({
            "iss": "https://accounts.google.com", "aud": "app", "sub": "person",
            "iat": 1700000000, "exp": 1700000300, "email": "user@alias.example",
            "email_verified": true, "hd": "org.example", "other": "ignored"
        });
        let claims = serde_json::from_value(fields.clone()).unwrap();
        let user = identity(&claims);
        assert_eq!(user.hosted_domain.as_deref(), Some("org.example"));
        assert_eq!(user.email.as_deref(), Some("user@alias.example"));
        fields.as_object_mut().unwrap().remove("hd");
        let claims = serde_json::from_value(fields).unwrap();
        assert!(identity(&claims).hosted_domain.is_none());
    }
}
