use crate::models::CookieItem;
use url::Url;
use uuid::Uuid;

/// Match stored cookies against a target URL and build the `Cookie` header value.
pub fn build_cookie_header(cookies: &[CookieItem], target_url: &Url) -> Option<String> {
    let host = target_url.host_str()?.to_lowercase();
    let req_path = target_url.path();
    let is_https = target_url.scheme() == "https";

    let mut pairs = Vec::new();
    for c in cookies {
        if c.secure && !is_https {
            continue;
        }
        let domain = c.domain.trim_start_matches('.').to_lowercase();
        let domain_matches = host == domain || host.ends_with(&format!(".{}", domain));
        if !domain_matches {
            continue;
        }
        let path = if c.path.is_empty() { "/" } else { &c.path };
        if !req_path.starts_with(path) {
            continue;
        }
        pairs.push(format!("{}={}", c.name, c.value));
    }

    if pairs.is_empty() {
        None
    } else {
        Some(pairs.join("; "))
    }
}

/// Parse a `Set-Cookie` header into a `CookieItem`.
pub fn parse_set_cookie(header_value: &str, request_url: &Url) -> Option<CookieItem> {
    let mut parts = header_value.split(';').map(|s| s.trim());
    let first = parts.next()?;
    let (name, value) = first.split_once('=')?;

    let mut domain = request_url
        .host_str()
        .unwrap_or("localhost")
        .to_lowercase();
    let mut path = "/".to_string();
    let mut expires = None;
    let mut http_only = false;
    let mut secure = false;

    for attr in parts {
        if attr.is_empty() {
            continue;
        }
        if let Some((k, v)) = attr.split_once('=') {
            match k.trim().to_lowercase().as_str() {
                "domain" => {
                    let d = v.trim().trim_start_matches('.').to_lowercase();
                    if !d.is_empty() {
                        domain = d;
                    }
                }
                "path" => {
                    if !v.trim().is_empty() {
                        path = v.trim().to_string();
                    }
                }
                "expires" => {
                    expires = Some(v.trim().to_string());
                }
                "max-age" => {
                    if expires.is_none() {
                        expires = Some(format!("Max-Age={}", v.trim()));
                    }
                }
                _ => {}
            }
        } else {
            match attr.to_lowercase().as_str() {
                "httponly" => http_only = true,
                "secure" => secure = true,
                _ => {}
            }
        }
    }

    Some(CookieItem {
        id: Uuid::new_v4().to_string(),
        domain,
        path,
        name: name.trim().to_string(),
        value: value.trim().to_string(),
        expires,
        http_only,
        secure,
    })
}

/// Upsert parsed cookies into the workspace cookie list (matching by domain, path, name).
pub fn merge_cookies(existing: &mut Vec<CookieItem>, incoming: &[CookieItem]) {
    for inc in incoming {
        if let Some(pos) = existing.iter().position(|c| {
            c.domain.eq_ignore_ascii_case(&inc.domain)
                && c.path == inc.path
                && c.name == inc.name
        }) {
            existing[pos].value = inc.value.clone();
            existing[pos].expires = inc.expires.clone();
            existing[pos].http_only = inc.http_only;
            existing[pos].secure = inc.secure;
        } else {
            existing.push(inc.clone());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_and_match_cookie() {
        let url = Url::parse("https://api.example.com/v1/items").unwrap();
        let parsed = parse_set_cookie(
            "session_id=abc123; Domain=.example.com; Path=/v1; HttpOnly; Secure",
            &url,
        )
        .unwrap();
        assert_eq!(parsed.name, "session_id");
        assert_eq!(parsed.value, "abc123");
        assert_eq!(parsed.domain, "example.com");
        assert_eq!(parsed.path, "/v1");
        assert!(parsed.http_only);
        assert!(parsed.secure);

        let header = build_cookie_header(&[parsed], &url);
        assert_eq!(header.as_deref(), Some("session_id=abc123"));
    }
}
