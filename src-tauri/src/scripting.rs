use crate::models::{ApiRequest, EnvVariable, HttpResponseData, TestResult, WorkspaceData};
use boa_engine::{Context, Source};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptExecutionOutput {
    pub env_updates: HashMap<String, Option<String>>,
    pub global_updates: HashMap<String, Option<String>>,
    pub collection_updates: HashMap<String, Option<String>>,
    pub test_results: Vec<TestResult>,
    pub logs: Vec<String>,
    pub error: Option<String>,
}

impl Default for ScriptExecutionOutput {
    fn default() -> Self {
        Self {
            env_updates: HashMap::new(),
            global_updates: HashMap::new(),
            collection_updates: HashMap::new(),
            test_results: Vec::new(),
            logs: Vec::new(),
            error: None,
        }
    }
}

#[derive(Serialize)]
struct ScriptInitPayload<'a> {
    env: HashMap<String, String>,
    globals: HashMap<String, String>,
    collection_vars: HashMap<String, String>,
    request: ScriptRequestView<'a>,
    response: Option<ScriptResponseView<'a>>,
}

#[derive(Serialize)]
struct ScriptRequestView<'a> {
    name: &'a str,
    method: &'a str,
    url: &'a str,
    headers: HashMap<String, String>,
}

#[derive(Serialize)]
struct ScriptResponseView<'a> {
    code: u16,
    status: &'a str,
    response_time: u64,
    body: &'a str,
    headers: HashMap<String, String>,
}

#[derive(Deserialize)]
struct JsRuntimeResult {
    env_updates: HashMap<String, Option<String>>,
    global_updates: HashMap<String, Option<String>>,
    collection_updates: HashMap<String, Option<String>>,
    tests: Vec<TestResult>,
    logs: Vec<String>,
    error: Option<String>,
}

const PM_SHIM: &str = r#"
(function(initJson) {
  const state = JSON.parse(initJson);
  const envMap = Object.assign({}, state.env);
  const globalsMap = Object.assign({}, state.globals);
  const colMap = Object.assign({}, state.collection_vars);
  const envUpdates = {};
  const globalUpdates = {};
  const collectionUpdates = {};
  const testResults = [];
  const logs = [];

  function formatArg(a) {
    if (typeof a === 'string') return a;
    try { return JSON.stringify(a); } catch (_) { return String(a); }
  }

  globalThis.console = {
    log: function() { logs.push(Array.prototype.slice.call(arguments).map(formatArg).join(' ')); },
    info: function() { logs.push('[INFO] ' + Array.prototype.slice.call(arguments).map(formatArg).join(' ')); },
    warn: function() { logs.push('[WARN] ' + Array.prototype.slice.call(arguments).map(formatArg).join(' ')); },
    error: function() { logs.push('[ERROR] ' + Array.prototype.slice.call(arguments).map(formatArg).join(' ')); }
  };

  function makeExpect(actual, negated) {
    function assert(cond, msg) {
      const ok = negated ? !cond : !!cond;
      if (!ok) {
        throw new Error(negated ? ('Expected NOT: ' + msg) : msg);
      }
    }
    const api = {
      get to() { return api; },
      get be() { return api; },
      get been() { return api; },
      get is() { return api; },
      get that() { return api; },
      get which() { return api; },
      get and() { return api; },
      get has() { return api; },
      get have() { return api; },
      get with() { return api; },
      get at() { return api; },
      get of() { return api; },
      get same() { return api; },
      get not() { return makeExpect(actual, !negated); },
      equal: function(expected) {
        assert(actual === expected, 'Expected ' + JSON.stringify(actual) + ' to equal ' + JSON.stringify(expected));
        return api;
      },
      eql: function(expected) {
        assert(JSON.stringify(actual) === JSON.stringify(expected), 'Expected ' + JSON.stringify(actual) + ' to deeply equal ' + JSON.stringify(expected));
        return api;
      },
      a: function(typeName) {
        const t = typeName.toLowerCase();
        const ok = t === 'array' ? Array.isArray(actual) : (t === 'null' ? actual === null : typeof actual === t);
        assert(ok, 'Expected ' + JSON.stringify(actual) + ' to be a ' + typeName);
        return api;
      },
      an: function(typeName) { return api.a(typeName); },
      include: function(sub) {
        let ok = false;
        if (typeof actual === 'string' || Array.isArray(actual)) ok = actual.indexOf(sub) !== -1;
        else if (actual && typeof actual === 'object') ok = Object.prototype.hasOwnProperty.call(actual, sub);
        assert(ok, 'Expected ' + JSON.stringify(actual) + ' to include ' + JSON.stringify(sub));
        return api;
      },
      contain: function(sub) { return api.include(sub); },
      property: function(prop, val) {
        const hasProp = actual != null && Object.prototype.hasOwnProperty.call(actual, prop);
        assert(hasProp, 'Expected object to have property ' + JSON.stringify(prop));
        if (arguments.length > 1) {
          assert(actual[prop] === val, 'Expected property ' + prop + ' to equal ' + JSON.stringify(val) + ', got ' + JSON.stringify(actual[prop]));
        }
        return makeExpect(actual ? actual[prop] : undefined, false);
      },
      lengthOf: function(len) {
        const actualLen = actual != null ? actual.length : undefined;
        assert(actualLen === len, 'Expected length ' + len + ', got ' + actualLen);
        return api;
      },
      above: function(n) { assert(actual > n, 'Expected ' + actual + ' to be above ' + n); return api; },
      below: function(n) { assert(actual < n, 'Expected ' + actual + ' to be below ' + n); return api; },
      least: function(n) { assert(actual >= n, 'Expected ' + actual + ' to be at least ' + n); return api; },
      most: function(n) { assert(actual <= n, 'Expected ' + actual + ' to be at most ' + n); return api; },
      oneOf: function(list) {
        assert(Array.isArray(list) && list.indexOf(actual) !== -1, 'Expected ' + JSON.stringify(actual) + ' to be one of ' + JSON.stringify(list));
        return api;
      },
      get true() { assert(actual === true, 'Expected ' + JSON.stringify(actual) + ' to be true'); return api; },
      get false() { assert(actual === false, 'Expected ' + JSON.stringify(actual) + ' to be false'); return api; },
      get null() { assert(actual === null, 'Expected ' + JSON.stringify(actual) + ' to be null'); return api; },
      get undefined() { assert(actual === undefined, 'Expected ' + JSON.stringify(actual) + ' to be undefined'); return api; },
      get ok() { assert(!!actual, 'Expected ' + JSON.stringify(actual) + ' to be truthy'); return api; },
      get exist() { assert(actual !== null && actual !== undefined, 'Expected value to exist'); return api; },
      get empty() {
        const len = actual == null ? 0 : (Array.isArray(actual) || typeof actual === 'string' ? actual.length : Object.keys(actual).length);
        assert(len === 0, 'Expected value to be empty');
        return api;
      }
    };
    return api;
  }

  const respHeadersLower = {};
  if (state.response && state.response.headers) {
    for (const k of Object.keys(state.response.headers)) {
      respHeadersLower[k.toLowerCase()] = state.response.headers[k];
    }
  }

  const responseObj = state.response ? {
    code: state.response.code,
    status: state.response.status,
    responseTime: state.response.response_time,
    text: function() { return state.response.body; },
    json: function() { return JSON.parse(state.response.body); },
    headers: {
      get: function(name) { return respHeadersLower[String(name).toLowerCase()]; },
      has: function(name) { return Object.prototype.hasOwnProperty.call(respHeadersLower, String(name).toLowerCase()); }
    },
    to: {
      have: {
        status: function(expected) {
          if (typeof expected === 'number' && state.response.code !== expected) {
            throw new Error('Expected status code ' + expected + ', got ' + state.response.code);
          }
          if (typeof expected === 'string' && state.response.status.toLowerCase() !== expected.toLowerCase()) {
            throw new Error('Expected status "' + expected + '", got "' + state.response.status + '"');
          }
        },
        header: function(name, val) {
          const got = respHeadersLower[String(name).toLowerCase()];
          if (got === undefined) throw new Error('Expected response header "' + name + '" to exist');
          if (val !== undefined && got !== val) throw new Error('Expected header "' + name + '" to equal "' + val + '", got "' + got + '"');
        },
        jsonBody: function(path) {
          const parsed = JSON.parse(state.response.body);
          if (path !== undefined && parsed[path] === undefined) {
            throw new Error('Expected JSON body to have property "' + path + '"');
          }
        }
      },
      be: {
        get ok() {
          if (state.response.code < 200 || state.response.code >= 300) {
            throw new Error('Expected 2xx status, got ' + state.response.code);
          }
        },
        get json() {
          JSON.parse(state.response.body);
        }
      }
    }
  } : undefined;

  globalThis.pm = {
    environment: {
      get: function(k) { return envMap[k]; },
      set: function(k, v) { const s = String(v); envMap[k] = s; envUpdates[k] = s; },
      unset: function(k) { delete envMap[k]; envUpdates[k] = null; },
      has: function(k) { return Object.prototype.hasOwnProperty.call(envMap, k); }
    },
    globals: {
      get: function(k) { return globalsMap[k]; },
      set: function(k, v) { const s = String(v); globalsMap[k] = s; globalUpdates[k] = s; },
      unset: function(k) { delete globalsMap[k]; globalUpdates[k] = null; },
      has: function(k) { return Object.prototype.hasOwnProperty.call(globalsMap, k); }
    },
    collectionVariables: {
      get: function(k) { return colMap[k]; },
      set: function(k, v) { const s = String(v); colMap[k] = s; collectionUpdates[k] = s; },
      unset: function(k) { delete colMap[k]; collectionUpdates[k] = null; }
    },
    variables: {
      get: function(k) {
        if (Object.prototype.hasOwnProperty.call(envMap, k)) return envMap[k];
        if (Object.prototype.hasOwnProperty.call(colMap, k)) return colMap[k];
        return globalsMap[k];
      },
      set: function(k, v) { const s = String(v); envMap[k] = s; envUpdates[k] = s; }
    },
    request: state.request,
    response: responseObj,
    test: function(name, fn) {
      try {
        fn();
        testResults.push({ name: String(name), passed: true, error: null });
      } catch (e) {
        testResults.push({ name: String(name), passed: false, error: e && e.message ? String(e.message) : String(e) });
      }
    },
    expect: function(actual) { return makeExpect(actual, false); }
  };

  globalThis.__postbean_collect = function(errMsg) {
    return JSON.stringify({
      env_updates: envUpdates,
      global_updates: globalUpdates,
      collection_updates: collectionUpdates,
      tests: testResults,
      logs: logs,
      error: errMsg || null
    });
  };
})
"#;

fn env_slice_to_map(vars: &[EnvVariable]) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for v in vars {
        if v.enabled && !v.key.trim().is_empty() {
            let val = if !v.current_value.is_empty() {
                v.current_value.clone()
            } else {
                v.initial_value.clone()
            };
            map.insert(v.key.clone(), val);
        }
    }
    map
}

pub fn run_script(
    script_code: &str,
    workspace: &WorkspaceData,
    active_env_id: Option<&str>,
    collection_vars: &[EnvVariable],
    request: &ApiRequest,
    response: Option<&HttpResponseData>,
) -> ScriptExecutionOutput {
    if script_code.trim().is_empty() {
        return ScriptExecutionOutput::default();
    }

    let env_id = active_env_id.or(workspace.active_environment_id.as_deref());
    let env_map = env_id
        .and_then(|id| workspace.environments.iter().find(|e| e.id == id))
        .map(|e| env_slice_to_map(&e.variables))
        .unwrap_or_default();

    let globals_map = env_slice_to_map(&workspace.globals);
    let col_map = env_slice_to_map(collection_vars);

    let req_headers: HashMap<String, String> = request
        .headers
        .iter()
        .filter(|h| h.enabled && !h.key.is_empty())
        .map(|h| (h.key.clone(), h.value.clone()))
        .collect();

    let resp_view = response.map(|r| ScriptResponseView {
        code: r.status,
        status: &r.status_text,
        response_time: r.duration_ms,
        body: &r.body,
        headers: r
            .headers
            .iter()
            .map(|h| (h.key.clone(), h.value.clone()))
            .collect(),
    });

    let payload = ScriptInitPayload {
        env: env_map,
        globals: globals_map,
        collection_vars: col_map,
        request: ScriptRequestView {
            name: &request.name,
            method: &request.method,
            url: &request.url,
            headers: req_headers,
        },
        response: resp_view,
    };

    let init_json = match serde_json::to_string(&payload) {
        Ok(j) => j,
        Err(e) => {
            return ScriptExecutionOutput {
                error: Some(format!("Failed to serialize script context: {}", e)),
                ..Default::default()
            }
        }
    };

    let mut context = Context::default();
    let bootstrap_code = format!(
        "({});",
        format!("{PM_SHIM}({})", serde_json::to_string(&init_json).unwrap())
    );

    if let Err(e) = context.eval(Source::from_bytes(&bootstrap_code)) {
        return ScriptExecutionOutput {
            error: Some(format!("Script runtime init error: {}", e)),
            ..Default::default()
        };
    }

    let script_err = match context.eval(Source::from_bytes(script_code)) {
        Ok(_) => None,
        Err(e) => Some(e.to_string()),
    };

    let collect_call = match &script_err {
        Some(err) => format!(
            "globalThis.__postbean_collect({})",
            serde_json::to_string(err).unwrap_or_else(|_| "\"Script error\"".to_string())
        ),
        None => "globalThis.__postbean_collect(null)".to_string(),
    };

    match context.eval(Source::from_bytes(&collect_call)) {
        Ok(val) => {
            let json_str = val
                .as_string()
                .map(|s| s.to_std_string_escaped())
                .unwrap_or_default();
            match serde_json::from_str::<JsRuntimeResult>(&json_str) {
                Ok(parsed) => ScriptExecutionOutput {
                    env_updates: parsed.env_updates,
                    global_updates: parsed.global_updates,
                    collection_updates: parsed.collection_updates,
                    test_results: parsed.tests,
                    logs: parsed.logs,
                    error: parsed.error,
                },
                Err(e) => ScriptExecutionOutput {
                    error: Some(format!("Failed to parse script result: {}", e)),
                    ..Default::default()
                },
            }
        }
        Err(e) => ScriptExecutionOutput {
            error: Some(format!("Failed to collect script result: {}", e)),
            ..Default::default()
        },
    }
}

/// Apply env/global mutations produced by `pm.environment.set` / `pm.globals.set` back into WorkspaceData.
pub fn apply_variable_updates(
    workspace: &mut WorkspaceData,
    active_env_id: Option<&str>,
    output: &ScriptExecutionOutput,
) {
    let env_id = active_env_id
        .map(|s| s.to_string())
        .or_else(|| workspace.active_environment_id.clone());

    if let Some(id) = env_id {
        if let Some(env) = workspace.environments.iter_mut().find(|e| e.id == id) {
            apply_map_to_vec(&mut env.variables, &output.env_updates);
        }
    }

    if !output.global_updates.is_empty() {
        apply_map_to_vec(&mut workspace.globals, &output.global_updates);
    }
}

fn apply_map_to_vec(vars: &mut Vec<EnvVariable>, updates: &HashMap<String, Option<String>>) {
    for (key, val_opt) in updates {
        match val_opt {
            Some(new_val) => {
                if let Some(existing) = vars.iter_mut().find(|v| v.key == *key) {
                    existing.current_value = new_val.clone();
                } else {
                    vars.push(EnvVariable {
                        id: Uuid::new_v4().to_string(),
                        key: key.clone(),
                        initial_value: new_val.clone(),
                        current_value: new_val.clone(),
                        var_type: "default".to_string(),
                        enabled: true,
                    });
                }
            }
            None => {
                vars.retain(|v| v.key != *key);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{AppSettings, AuthConfig, BodyConfig, Environment, RequestSettings};

    #[test]
    fn test_pm_test_and_environment_mutation() {
        let env_id = "env-1".to_string();
        let ws = WorkspaceData {
            collections: vec![],
            environments: vec![Environment {
                id: env_id.clone(),
                name: "Dev".to_string(),
                variables: vec![EnvVariable {
                    id: "v1".to_string(),
                    key: "token".to_string(),
                    initial_value: "old".to_string(),
                    current_value: "old".to_string(),
                    var_type: "default".to_string(),
                    enabled: true,
                }],
            }],
            globals: vec![],
            active_environment_id: Some(env_id.clone()),
            history: vec![],
            cookies: vec![],
            mock_servers: vec![],
            settings: AppSettings::default(),
        };

        let req = ApiRequest {
            id: "r1".to_string(),
            name: "Test".to_string(),
            method: "GET".to_string(),
            url: "https://example.com".to_string(),
            params: vec![],
            headers: vec![],
            auth: AuthConfig::None,
            body: BodyConfig::default(),
            pre_request_script: String::new(),
            post_response_script: String::new(),
            settings: RequestSettings::default(),
            description: String::new(),
        };

        let resp = HttpResponseData {
            status: 200,
            status_text: "OK".to_string(),
            duration_ms: 42,
            size_bytes: 28,
            header_size_bytes: 20,
            headers: vec![],
            cookies: vec![],
            body: r#"{"id": 7, "name": "postbean"}"#.to_string(),
            is_binary: false,
            content_type: "application/json".to_string(),
            resolved_url: "https://example.com".to_string(),
            request_headers_sent: vec![],
            test_results: vec![],
            script_logs: vec![],
            script_error: None,
        };

        let script = r#"
            pm.test("Status is 200", function() {
                pm.response.to.have.status(200);
            });
            pm.test("Body has name postbean", function() {
                const json = pm.response.json();
                pm.expect(json.name).to.equal("postbean");
                pm.expect(json.id).to.be.above(5);
                pm.environment.set("lastId", json.id);
            });
            pm.test("Intentional failure", function() {
                pm.expect(1).to.equal(2);
            });
            console.log("prev token:", pm.environment.get("token"));
        "#;

        let out = run_script(script, &ws, Some(&env_id), &[], &req, Some(&resp));
        assert!(out.error.is_none());
        assert_eq!(out.test_results.len(), 3);
        assert!(out.test_results[0].passed);
        assert!(out.test_results[1].passed);
        assert!(!out.test_results[2].passed);
        assert_eq!(out.env_updates.get("lastId"), Some(&Some("7".to_string())));
        assert_eq!(out.logs, vec!["prev token: old"]);
    }
}
