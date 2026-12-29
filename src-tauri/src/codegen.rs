use crate::http_client::{apply_default_protocol, normalize_default_protocol};
use crate::models::{ApiRequest, AuthConfig};
use crate::variables::interpolate;
use base64::{engine::general_purpose::STANDARD, Engine};
use std::collections::HashMap;
use url::Url;

fn esc_single(s: &str) -> String {
    s.replace('\'', "'\\''")
}

fn esc_double(s: &str) -> String {
    s.replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace('\r', "\\r")
        .replace('\n', "\\n")
}

fn resolved_headers(req: &ApiRequest, vars: &HashMap<String, String>) -> Vec<(String, String)> {
    let mut headers: Vec<(String, String)> = req
        .headers
        .iter()
        .filter(|h| h.enabled && !h.key.trim().is_empty())
        .map(|h| (interpolate(&h.key, vars), interpolate(&h.value, vars)))
        .collect();

    match &req.auth {
        AuthConfig::Bearer { token } if !token.is_empty() => {
            headers.push((
                "Authorization".to_string(),
                format!("Bearer {}", interpolate(token, vars)),
            ));
        }
        AuthConfig::Basic { username, password } => {
            let creds = format!(
                "{}:{}",
                interpolate(username, vars),
                interpolate(password, vars)
            );
            headers.push((
                "Authorization".to_string(),
                format!("Basic {}", STANDARD.encode(creds)),
            ));
        }
        AuthConfig::ApiKey { key, value, add_to } if add_to == "header" && !key.is_empty() => {
            headers.push((interpolate(key, vars), interpolate(value, vars)));
        }
        _ => {}
    }

    let has_ct = headers
        .iter()
        .any(|(k, _)| k.eq_ignore_ascii_case("content-type"));

    if !has_ct {
        match req.body.mode.as_str() {
            "raw" => {
                let ct = match req.body.raw_language.as_str() {
                    "json" => "application/json",
                    "javascript" => "application/javascript",
                    "html" => "text/html",
                    "xml" => "application/xml",
                    _ => "text/plain",
                };
                headers.push(("Content-Type".to_string(), ct.to_string()));
            }
            "graphql" => {
                headers.push(("Content-Type".to_string(), "application/json".to_string()));
            }
            "urlencoded" => {
                headers.push((
                    "Content-Type".to_string(),
                    "application/x-www-form-urlencoded".to_string(),
                ));
            }
            _ => {}
        }
    }

    headers
}

fn resolved_url(
    req: &ApiRequest,
    vars: &HashMap<String, String>,
    default_protocol: &str,
) -> String {
    let mut url = apply_default_protocol(&interpolate(&req.url, vars), default_protocol);
    if let AuthConfig::ApiKey { key, value, add_to } = &req.auth {
        if add_to == "query" && !key.is_empty() {
            let sep = if url.contains('?') { '&' } else { '?' };
            url.push_str(&format!(
                "{}{}={}",
                sep,
                interpolate(key, vars),
                interpolate(value, vars)
            ));
        }
    }
    url
}

fn resolved_body(req: &ApiRequest, vars: &HashMap<String, String>) -> Option<String> {
    match req.body.mode.as_str() {
        "raw" => {
            let b = interpolate(&req.body.raw, vars);
            if b.is_empty() { None } else { Some(b) }
        }
        "graphql" => {
            let q = interpolate(&req.body.graphql.query, vars);
            let v_str = interpolate(&req.body.graphql.variables, vars);
            let v_json: serde_json::Value =
                serde_json::from_str(&v_str).unwrap_or(serde_json::json!({}));
            Some(
                serde_json::json!({
                    "query": q,
                    "variables": v_json
                })
                .to_string(),
            )
        }
        "urlencoded" => {
            let pairs: Vec<String> = req
                .body
                .urlencoded
                .iter()
                .filter(|kv| kv.enabled && !kv.key.is_empty())
                .map(|kv| {
                    format!(
                        "{}={}",
                        interpolate(&kv.key, vars),
                        interpolate(&kv.value, vars)
                    )
                })
                .collect();
            if pairs.is_empty() {
                None
            } else {
                Some(pairs.join("&"))
            }
        }
        _ => None,
    }
}

fn content_type_of(headers: &[(String, String)]) -> String {
    headers
        .iter()
        .find(|(k, _)| k.eq_ignore_ascii_case("content-type"))
        .map(|(_, v)| v.clone())
        .unwrap_or_else(|| "application/json".to_string())
}

fn split_url_parts(url_str: &str, default_protocol: &str) -> (String, String, u16, String) {
    if let Ok(u) = Url::parse(url_str) {
        let scheme = u.scheme().to_string();
        let host = u.host_str().unwrap_or("localhost").to_string();
        let port = u.port_or_known_default().unwrap_or(if scheme == "https" { 443 } else { 80 });
        let mut path = u.path().to_string();
        if let Some(q) = u.query() {
            path.push('?');
            path.push_str(q);
        }
        (scheme, host, port, path)
    } else {
        let proto = normalize_default_protocol(default_protocol);
        let default_port = if proto == "https" { 443 } else { 80 };
        (proto.to_string(), "example.com".to_string(), default_port, "/".to_string())
    }
}

pub fn generate_code(
    req: &ApiRequest,
    language: &str,
    vars: &HashMap<String, String>,
    default_protocol: &str,
) -> String {
    let url = resolved_url(req, vars, default_protocol);
    let headers = resolved_headers(req, vars);
    let body = resolved_body(req, vars);
    let method = req.method.to_uppercase();
    let method_lower = method.to_lowercase();
    let ct = content_type_of(&headers);

    match language {
        "curl" => {
            let mut lines = vec![format!(
                "curl --location --request {} '{}'",
                method,
                esc_single(&url)
            )];
            for (k, v) in &headers {
                lines.push(format!("--header '{}: {}'", esc_single(k), esc_single(v)));
            }
            if req.body.mode == "urlencoded" {
                for kv in req.body.urlencoded.iter().filter(|k| k.enabled && !k.key.is_empty()) {
                    lines.push(format!(
                        "--data-urlencode '{}={}'",
                        esc_single(&interpolate(&kv.key, vars)),
                        esc_single(&interpolate(&kv.value, vars))
                    ));
                }
            } else if req.body.mode == "form-data" {
                for kv in req.body.form_data.iter().filter(|k| k.enabled && !k.key.is_empty()) {
                    let val = if kv.field_type == "file" {
                        format!("@\"{}\"", interpolate(&kv.value, vars))
                    } else {
                        format!("\"{}\"", interpolate(&kv.value, vars))
                    };
                    lines.push(format!(
                        "--form '{}={}'",
                        esc_single(&interpolate(&kv.key, vars)),
                        val
                    ));
                }
            } else if let Some(b) = &body {
                lines.push(format!("--data '{}'", esc_single(b)));
            }
            lines.join(" \\\n  ")
        }

        "http" => {
            let (_, host, _, path) = split_url_parts(&url, default_protocol);
            let mut out = format!("{} {} HTTP/1.1\nHost: {}\n", method, path, host);
            for (k, v) in &headers {
                out.push_str(&format!("{}: {}\n", k, v));
            }
            if let Some(b) = &body {
                out.push_str(&format!("Content-Length: {}\n\n{}", b.len(), b));
            }
            out
        }

        "javascript" | "javascript-fetch" | "nodejs-fetch" => {
            let mut code = String::from("const headers = new Headers();\n");
            for (k, v) in &headers {
                code.push_str(&format!(
                    "headers.append(\"{}\", \"{}\");\n",
                    esc_double(k),
                    esc_double(v)
                ));
            }
            code.push_str(&format!(
                "\nconst response = await fetch(\"{}\", {{\n  method: \"{}\",\n  headers,\n",
                esc_double(&url),
                method
            ));
            if let Some(b) = &body {
                code.push_str(&format!("  body: \"{}\",\n", esc_double(b)));
            }
            code.push_str("});\n\nconst result = await response.text();\nconsole.log(response.status, result);\n");
            code
        }

        "javascript-axios" | "nodejs-axios" => {
            let import_line = if language == "nodejs-axios" {
                "const axios = require('axios');\n\n"
            } else {
                "import axios from 'axios';\n\n"
            };
            let mut code = format!(
                "{}const config = {{\n  method: '{}',\n  url: '{}',\n  headers: {{\n",
                import_line,
                method_lower,
                esc_single(&url)
            );
            for (k, v) in &headers {
                code.push_str(&format!("    '{}': '{}',\n", esc_single(k), esc_single(v)));
            }
            code.push_str("  },\n");
            if let Some(b) = &body {
                code.push_str(&format!("  data: \"{}\",\n", esc_double(b)));
            }
            code.push_str("};\n\naxios.request(config)\n  .then((res) => console.log(res.status, res.data))\n  .catch((err) => console.error(err));\n");
            code
        }

        "javascript-xhr" => {
            let mut code = String::from("const xhr = new XMLHttpRequest();\nxhr.withCredentials = true;\n\nxhr.addEventListener(\"readystatechange\", function() {\n  if (this.readyState === 4) {\n    console.log(this.status, this.responseText);\n  }\n});\n\n");
            code.push_str(&format!(
                "xhr.open(\"{}\", \"{}\");\n",
                method,
                esc_double(&url)
            ));
            for (k, v) in &headers {
                code.push_str(&format!(
                    "xhr.setRequestHeader(\"{}\", \"{}\");\n",
                    esc_double(k),
                    esc_double(v)
                ));
            }
            match &body {
                Some(b) => code.push_str(&format!("\nxhr.send(\"{}\");\n", esc_double(b))),
                None => code.push_str("\nxhr.send();\n"),
            }
            code
        }

        "javascript-jquery" => {
            let mut code = format!(
                "const settings = {{\n  url: \"{}\",\n  method: \"{}\",\n  headers: {{\n",
                esc_double(&url),
                method
            );
            for (k, v) in &headers {
                code.push_str(&format!("    \"{}\": \"{}\",\n", esc_double(k), esc_double(v)));
            }
            code.push_str("  },\n");
            if let Some(b) = &body {
                code.push_str(&format!("  data: \"{}\",\n", esc_double(b)));
            }
            code.push_str("};\n\n$.ajax(settings).done(function (response) {\n  console.log(response);\n});\n");
            code
        }

        "nodejs-native" => {
            let (scheme, host, port, path) = split_url_parts(&url, default_protocol);
            let mod_name = if scheme == "https" { "https" } else { "http" };
            let mut code = format!(
                "const {} = require('{}');\n\nconst options = {{\n  method: '{}',\n  hostname: '{}',\n  port: {},\n  path: '{}',\n  headers: {{\n",
                mod_name,
                mod_name,
                method,
                esc_single(&host),
                port,
                esc_single(&path)
            );
            for (k, v) in &headers {
                code.push_str(&format!("    '{}': '{}',\n", esc_single(k), esc_single(v)));
            }
            code.push_str(&format!(
                "  }}\n}};\n\nconst req = {}.request(options, (res) => {{\n  const chunks = [];\n  res.on('data', (chunk) => chunks.push(chunk));\n  res.on('end', () => console.log(res.statusCode, Buffer.concat(chunks).toString()));\n}});\n\nreq.on('error', console.error);\n",
                mod_name
            ));
            if let Some(b) = &body {
                code.push_str(&format!("req.write(\"{}\");\n", esc_double(b)));
            }
            code.push_str("req.end();\n");
            code
        }

        "python" | "python-requests" => {
            let mut code = format!(
                "import requests\n\nurl = \"{}\"\nheaders = {{\n",
                esc_double(&url)
            );
            for (k, v) in &headers {
                code.push_str(&format!("    \"{}\": \"{}\",\n", esc_double(k), esc_double(v)));
            }
            code.push_str("}\n");
            if let Some(b) = &body {
                code.push_str(&format!("payload = \"\"\"{}\"\"\"\n", b));
                code.push_str(&format!(
                    "\nresponse = requests.request(\"{}\", url, headers=headers, data=payload)\nprint(response.status_code, response.text)\n",
                    method
                ));
            } else {
                code.push_str(&format!(
                    "\nresponse = requests.request(\"{}\", url, headers=headers)\nprint(response.status_code, response.text)\n",
                    method
                ));
            }
            code
        }

        "python-httpx" => {
            let mut code = format!(
                "import httpx\n\nurl = \"{}\"\nheaders = {{\n",
                esc_double(&url)
            );
            for (k, v) in &headers {
                code.push_str(&format!("    \"{}\": \"{}\",\n", esc_double(k), esc_double(v)));
            }
            code.push_str("}\n");
            if let Some(b) = &body {
                code.push_str(&format!("payload = \"\"\"{}\"\"\"\n", b));
                code.push_str(&format!(
                    "\nwith httpx.Client() as client:\n    res = client.request(\"{}\", url, headers=headers, content=payload)\n    print(res.status_code, res.text)\n",
                    method
                ));
            } else {
                code.push_str(&format!(
                    "\nwith httpx.Client() as client:\n    res = client.request(\"{}\", url, headers=headers)\n    print(res.status_code, res.text)\n",
                    method
                ));
            }
            code
        }

        "python-http-client" => {
            let (scheme, host, port, path) = split_url_parts(&url, default_protocol);
            let conn_cls = if scheme == "https" { "HTTPSConnection" } else { "HTTPConnection" };
            let mut code = format!(
                "import http.client\n\nconn = http.client.{}(\"{}\", {})\nheaders = {{\n",
                conn_cls,
                esc_double(&host),
                port
            );
            for (k, v) in &headers {
                code.push_str(&format!("    \"{}\": \"{}\",\n", esc_double(k), esc_double(v)));
            }
            code.push_str("}\n");
            let payload_arg = match &body {
                Some(b) => {
                    code.push_str(&format!("payload = \"\"\"{}\"\"\"\n", b));
                    "payload"
                }
                None => "\"\"",
            };
            code.push_str(&format!(
                "conn.request(\"{}\", \"{}\", {}, headers)\nres = conn.getresponse()\nprint(res.status, res.read().decode(\"utf-8\"))\n",
                method,
                esc_double(&path),
                payload_arg
            ));
            code
        }

        "rust" | "rust-reqwest" => {
            let mut code = String::from("use reqwest::Client;\n\n#[tokio::main]\nasync fn main() -> Result<(), Box<dyn std::error::Error>> {\n    let client = Client::new();\n");
            code.push_str(&format!(
                "    let res = client\n        .request(reqwest::Method::{}, \"{}\")\n",
                method,
                esc_double(&url)
            ));
            for (k, v) in &headers {
                code.push_str(&format!(
                    "        .header(\"{}\", \"{}\")\n",
                    esc_double(k),
                    esc_double(v)
                ));
            }
            if let Some(b) = &body {
                code.push_str(&format!("        .body(r#\"{}\"#)\n", b));
            }
            code.push_str("        .send()\n        .await?;\n\n    println!(\"Status: {}\", res.status());\n    println!(\"{}\", res.text().await?);\n    Ok(())\n}\n");
            code
        }

        "rust-ureq" => {
            let mut code = format!(
                "fn main() -> Result<(), Box<dyn std::error::Error>> {{\n    let req = ureq::request(\"{}\", \"{}\")\n",
                method,
                esc_double(&url)
            );
            for (k, v) in &headers {
                code.push_str(&format!(
                    "        .set(\"{}\", \"{}\")\n",
                    esc_double(k),
                    esc_double(v)
                ));
            }
            match &body {
                Some(b) => code.push_str(&format!("        .send_string(r#\"{}\"#)?;\n", b)),
                None => code.push_str("        .call()?;\n"),
            }
            code.push_str("    println!(\"Status: {}\", req.status());\n    println!(\"{}\", req.into_string()?);\n    Ok(())\n}\n");
            code
        }

        "go" | "go-native" => {
            let body_init = match &body {
                Some(b) => format!("strings.NewReader(`{}`)", b.replace('`', "` + \"`\" + `")),
                None => "nil".to_string(),
            };
            let mut code = format!(
                "package main\n\nimport (\n\t\"fmt\"\n\t\"io\"\n\t\"net/http\"\n\t\"strings\"\n)\n\nfunc main() {{\n\treq, err := http.NewRequest(\"{}\", \"{}\", {})\n\tif err != nil {{\n\t\tpanic(err)\n\t}}\n",
                method,
                esc_double(&url),
                body_init
            );
            for (k, v) in &headers {
                code.push_str(&format!(
                    "\treq.Header.Add(\"{}\", \"{}\")\n",
                    esc_double(k),
                    esc_double(v)
                ));
            }
            code.push_str("\tres, err := http.DefaultClient.Do(req)\n\tif err != nil {\n\t\tpanic(err)\n\t}\n\tdefer res.Body.Close()\n\tbody, _ := io.ReadAll(res.Body)\n\tfmt.Println(res.Status)\n\tfmt.Println(string(body))\n}\n");
            code
        }

        "java-okhttp" => {
            let mut code = String::from("OkHttpClient client = new OkHttpClient();\n");
            let body_arg = match &body {
                Some(b) => {
                    code.push_str(&format!(
                        "MediaType mediaType = MediaType.parse(\"{}\");\nRequestBody body = RequestBody.create(\"{}\", mediaType);\n",
                        esc_double(&ct),
                        esc_double(b)
                    ));
                    "body"
                }
                None => {
                    if matches!(method.as_str(), "POST" | "PUT" | "PATCH") {
                        code.push_str("RequestBody body = RequestBody.create(\"\", null);\n");
                        "body"
                    } else {
                        "null"
                    }
                }
            };
            code.push_str(&format!(
                "Request request = new Request.Builder()\n    .url(\"{}\")\n    .method(\"{}\", {})\n",
                esc_double(&url),
                method,
                body_arg
            ));
            for (k, v) in &headers {
                code.push_str(&format!(
                    "    .addHeader(\"{}\", \"{}\")\n",
                    esc_double(k),
                    esc_double(v)
                ));
            }
            code.push_str("    .build();\n\ntry (Response response = client.newCall(request).execute()) {\n    System.out.println(response.code());\n    System.out.println(response.body().string());\n}\n");
            code
        }

        "java-httpclient" => {
            let body_pub = match &body {
                Some(b) => format!("HttpRequest.BodyPublishers.ofString(\"{}\")", esc_double(b)),
                None => "HttpRequest.BodyPublishers.noBody()".to_string(),
            };
            let mut code = format!(
                "HttpClient client = HttpClient.newHttpClient();\nHttpRequest request = HttpRequest.newBuilder()\n    .uri(URI.create(\"{}\"))\n    .method(\"{}\", {})\n",
                esc_double(&url),
                method,
                body_pub
            );
            for (k, v) in &headers {
                code.push_str(&format!(
                    "    .header(\"{}\", \"{}\")\n",
                    esc_double(k),
                    esc_double(v)
                ));
            }
            code.push_str("    .build();\n\nHttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());\nSystem.out.println(response.statusCode());\nSystem.out.println(response.body());\n");
            code
        }

        "java-unirest" => {
            let mut code = format!(
                "HttpResponse<String> response = Unirest.request(\"{}\", \"{}\")\n",
                method,
                esc_double(&url)
            );
            for (k, v) in &headers {
                code.push_str(&format!(
                    "    .header(\"{}\", \"{}\")\n",
                    esc_double(k),
                    esc_double(v)
                ));
            }
            if let Some(b) = &body {
                code.push_str(&format!("    .body(\"{}\")\n", esc_double(b)));
            }
            code.push_str("    .asString();\nSystem.out.println(response.getStatus());\nSystem.out.println(response.getBody());\n");
            code
        }

        "kotlin-okhttp" => {
            let mut code = String::from("val client = OkHttpClient()\n");
            let body_arg = match &body {
                Some(b) => {
                    code.push_str(&format!(
                        "val mediaType = \"{}\".toMediaType()\nval body = \"{}\".toRequestBody(mediaType)\n",
                        esc_double(&ct),
                        esc_double(b)
                    ));
                    "body"
                }
                None => "null",
            };
            code.push_str(&format!(
                "val request = Request.Builder()\n    .url(\"{}\")\n    .method(\"{}\", {})\n",
                esc_double(&url),
                method,
                body_arg
            ));
            for (k, v) in &headers {
                code.push_str(&format!(
                    "    .addHeader(\"{}\", \"{}\")\n",
                    esc_double(k),
                    esc_double(v)
                ));
            }
            code.push_str("    .build()\n\nclient.newCall(request).execute().use { response ->\n    println(response.code)\n    println(response.body?.string())\n}\n");
            code
        }

        "csharp-httpclient" => {
            let mut code = format!(
                "using var client = new HttpClient();\nusing var request = new HttpRequestMessage(new HttpMethod(\"{}\"), \"{}\");\n",
                method,
                esc_double(&url)
            );
            for (k, v) in &headers {
                if !k.eq_ignore_ascii_case("content-type") {
                    code.push_str(&format!(
                        "request.Headers.TryAddWithoutValidation(\"{}\", \"{}\");\n",
                        esc_double(k),
                        esc_double(v)
                    ));
                }
            }
            if let Some(b) = &body {
                code.push_str(&format!(
                    "request.Content = new StringContent(\"{}\", Encoding.UTF8, \"{}\");\n",
                    esc_double(b),
                    esc_double(&ct)
                ));
            }
            code.push_str("\nvar response = await client.SendAsync(request);\nConsole.WriteLine(response.StatusCode);\nConsole.WriteLine(await response.Content.ReadAsStringAsync());\n");
            code
        }

        "csharp-restsharp" => {
            let cs_method = match method.as_str() {
                "GET" => "Method.Get",
                "POST" => "Method.Post",
                "PUT" => "Method.Put",
                "PATCH" => "Method.Patch",
                "DELETE" => "Method.Delete",
                "HEAD" => "Method.Head",
                "OPTIONS" => "Method.Options",
                _ => "Method.Get",
            };
            let mut code = format!(
                "var client = new RestClient();\nvar request = new RestRequest(\"{}\", {});\n",
                esc_double(&url),
                cs_method
            );
            for (k, v) in &headers {
                code.push_str(&format!(
                    "request.AddHeader(\"{}\", \"{}\");\n",
                    esc_double(k),
                    esc_double(v)
                ));
            }
            if let Some(b) = &body {
                code.push_str(&format!(
                    "request.AddStringBody(\"{}\", \"{}\");\n",
                    esc_double(b),
                    esc_double(&ct)
                ));
            }
            code.push_str("\nRestResponse response = await client.ExecuteAsync(request);\nConsole.WriteLine(response.Content);\n");
            code
        }

        "php-curl" => {
            let mut code = format!(
                "<?php\n$curl = curl_init();\n\ncurl_setopt_array($curl, [\n  CURLOPT_URL => '{}',\n  CURLOPT_RETURNTRANSFER => true,\n  CURLOPT_CUSTOMREQUEST => '{}',\n",
                esc_single(&url),
                method
            );
            if let Some(b) = &body {
                code.push_str(&format!("  CURLOPT_POSTFIELDS => '{}',\n", esc_single(b)));
            }
            if !headers.is_empty() {
                code.push_str("  CURLOPT_HTTPHEADER => [\n");
                for (k, v) in &headers {
                    code.push_str(&format!("    '{}: {}',\n", esc_single(k), esc_single(v)));
                }
                code.push_str("  ],\n");
            }
            code.push_str("]);\n\n$response = curl_exec($curl);\ncurl_close($curl);\necho $response;\n");
            code
        }

        "php-guzzle" => {
            let mut code = String::from("<?php\n$client = new \\GuzzleHttp\\Client();\n$response = $client->request(\n");
            code.push_str(&format!("  '{}',\n  '{}',\n  [\n", method, esc_single(&url)));
            if !headers.is_empty() {
                code.push_str("    'headers' => [\n");
                for (k, v) in &headers {
                    code.push_str(&format!("      '{}' => '{}',\n", esc_single(k), esc_single(v)));
                }
                code.push_str("    ],\n");
            }
            if let Some(b) = &body {
                code.push_str(&format!("    'body' => '{}',\n", esc_single(b)));
            }
            code.push_str("  ]\n);\necho $response->getBody();\n");
            code
        }

        "ruby-net-http" => {
            let rb_cls = match method.as_str() {
                "GET" => "Get",
                "POST" => "Post",
                "PUT" => "Put",
                "PATCH" => "Patch",
                "DELETE" => "Delete",
                "HEAD" => "Head",
                "OPTIONS" => "Options",
                _ => "Get",
            };
            let mut code = format!(
                "require 'uri'\nrequire 'net/http'\n\nurl = URI(\"{}\")\nhttp = Net::HTTP.new(url.host, url.port)\nhttp.use_ssl = (url.scheme == 'https')\n\nrequest = Net::HTTP::{}.new(url)\n",
                esc_double(&url),
                rb_cls
            );
            for (k, v) in &headers {
                code.push_str(&format!(
                    "request[\"{}\"] = \"{}\"\n",
                    esc_double(k),
                    esc_double(v)
                ));
            }
            if let Some(b) = &body {
                code.push_str(&format!("request.body = \"{}\"\n", esc_double(b)));
            }
            code.push_str("\nresponse = http.request(request)\nputs response.code\nputs response.read_body\n");
            code
        }

        "swift-urlsession" => {
            let mut code = format!(
                "import Foundation\n\nvar request = URLRequest(url: URL(string: \"{}\")!)\nrequest.httpMethod = \"{}\"\n",
                esc_double(&url),
                method
            );
            for (k, v) in &headers {
                code.push_str(&format!(
                    "request.addValue(\"{}\", forHTTPHeaderField: \"{}\")\n",
                    esc_double(v),
                    esc_double(k)
                ));
            }
            if let Some(b) = &body {
                code.push_str(&format!(
                    "request.httpBody = \"{}\".data(using: .utf8)\n",
                    esc_double(b)
                ));
            }
            code.push_str("\nlet (data, response) = try await URLSession.shared.data(for: request)\nprint(String(data: data, encoding: .utf8) ?? \"\")\n");
            code
        }

        "dart-http" => {
            let mut code = format!(
                "import 'package:http/http.dart' as http;\n\nvoid main() async {{\n  var request = http.Request('{}', Uri.parse('{}'));\n",
                method,
                esc_single(&url)
            );
            if !headers.is_empty() {
                code.push_str("  request.headers.addAll({\n");
                for (k, v) in &headers {
                    code.push_str(&format!("    '{}': '{}',\n", esc_single(k), esc_single(v)));
                }
                code.push_str("  });\n");
            }
            if let Some(b) = &body {
                code.push_str(&format!("  request.body = \"{}\";\n", esc_double(b)));
            }
            code.push_str("  var response = await request.send();\n  print(response.statusCode);\n  print(await response.stream.bytesToString());\n}\n");
            code
        }

        "c-libcurl" => {
            let mut code = format!(
                "#include <curl/curl.h>\n\nint main(void) {{\n  CURL *curl = curl_easy_init();\n  if (curl) {{\n    curl_easy_setopt(curl, CURLOPT_CUSTOMREQUEST, \"{}\");\n    curl_easy_setopt(curl, CURLOPT_URL, \"{}\");\n",
                method,
                esc_double(&url)
            );
            if !headers.is_empty() {
                code.push_str("    struct curl_slist *headers = NULL;\n");
                for (k, v) in &headers {
                    code.push_str(&format!(
                        "    headers = curl_slist_append(headers, \"{}: {}\");\n",
                        esc_double(k),
                        esc_double(v)
                    ));
                }
                code.push_str("    curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);\n");
            }
            if let Some(b) = &body {
                code.push_str(&format!(
                    "    curl_easy_setopt(curl, CURLOPT_POSTFIELDS, \"{}\");\n",
                    esc_double(b)
                ));
            }
            code.push_str("    curl_easy_perform(curl);\n    curl_easy_cleanup(curl);\n  }\n  return 0;\n}\n");
            code
        }

        "shell-wget" => {
            let mut lines = vec![format!("wget --method={}", method)];
            for (k, v) in &headers {
                lines.push(format!("--header='{}: {}'", esc_single(k), esc_single(v)));
            }
            if let Some(b) = &body {
                lines.push(format!("--body-data='{}'", esc_single(b)));
            }
            lines.push(format!("-qO- '{}'", esc_single(&url)));
            lines.join(" \\\n  ")
        }

        "shell-httpie" => {
            let mut parts = vec![format!("http {} '{}'", method, esc_single(&url))];
            for (k, v) in &headers {
                parts.push(format!("'{}:{}'", esc_single(k), esc_single(v)));
            }
            let cmd = parts.join(" \\\n  ");
            match &body {
                Some(b) => format!("printf '%s' '{}' | {}", esc_single(b), cmd),
                None => cmd,
            }
        }

        "powershell-restmethod" => {
            let mut code = String::from("$headers = @{}\n");
            for (k, v) in &headers {
                code.push_str(&format!(
                    "$headers.Add(\"{}\", \"{}\")\n",
                    esc_double(k),
                    esc_double(v)
                ));
            }
            if let Some(b) = &body {
                code.push_str(&format!("$body = @'\n{}\n'@\n", b));
                code.push_str(&format!(
                    "\n$response = Invoke-RestMethod '{}' -Method '{}' -Headers $headers -Body $body\n$response | ConvertTo-Json\n",
                    esc_single(&url),
                    method
                ));
            } else {
                code.push_str(&format!(
                    "\n$response = Invoke-RestMethod '{}' -Method '{}' -Headers $headers\n$response | ConvertTo-Json\n",
                    esc_single(&url),
                    method
                ));
            }
            code
        }

        _ => generate_code(req, "curl", vars, default_protocol),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{BodyConfig, RequestSettings};

    #[test]
    fn test_generate_multiple_languages() {
        let req = ApiRequest {
            id: "1".into(),
            name: "Demo".into(),
            method: "POST".into(),
            url: "https://api.example.com/items".into(),
            params: vec![],
            headers: vec![],
            auth: AuthConfig::Bearer { token: "tok123".into() },
            body: BodyConfig {
                mode: "raw".into(),
                raw: r#"{"a":1}"#.into(),
                raw_language: "json".into(),
                ..BodyConfig::default()
            },
            pre_request_script: String::new(),
            post_response_script: String::new(),
            settings: RequestSettings::default(),
            description: String::new(),
        };
        let vars = HashMap::new();
        for lang in [
            "curl",
            "http",
            "javascript-fetch",
            "javascript-axios",
            "nodejs-native",
            "python-requests",
            "python-httpx",
            "rust-reqwest",
            "go-native",
            "java-okhttp",
            "kotlin-okhttp",
            "csharp-httpclient",
            "php-curl",
            "ruby-net-http",
            "swift-urlsession",
            "dart-http",
            "c-libcurl",
            "shell-httpie",
            "powershell-restmethod",
        ] {
            let out = generate_code(&req, lang, &vars, "https");
            assert!(out.contains("api.example.com"), "failed for {}", lang);
            assert!(out.contains("tok123"), "missing bearer token for {}", lang);
        }
    }

    #[test]
    fn test_generate_code_respects_default_protocol() {
        let req = ApiRequest {
            id: "2".into(),
            name: "Local".into(),
            method: "GET".into(),
            url: "localhost:8080/api/ping".into(),
            params: vec![],
            headers: vec![],
            auth: AuthConfig::None,
            body: BodyConfig::default(),
            pre_request_script: String::new(),
            post_response_script: String::new(),
            settings: RequestSettings::default(),
            description: String::new(),
        };
        let vars = HashMap::new();

        let curl_http = generate_code(&req, "curl", &vars, "http");
        assert!(curl_http.contains("'http://localhost:8080/api/ping'"));

        let curl_https = generate_code(&req, "curl", &vars, "https");
        assert!(curl_https.contains("'https://localhost:8080/api/ping'"));

        let node_http = generate_code(&req, "nodejs-native", &vars, "http");
        assert!(node_http.contains("require('http')"));

        let node_https = generate_code(&req, "nodejs-native", &vars, "https");
        assert!(node_https.contains("require('https')"));
    }
}
