use crate::models::{EnvVariable, WorkspaceData};
use chrono::Utc;
use rand::Rng;
use regex::Regex;
use std::collections::HashMap;
use uuid::Uuid;

/// Build merged variable lookup map following Postman scope precedence:
/// Globals (lowest) < Collection Variables < Active Environment (highest).
pub fn build_variable_map(
    workspace: &WorkspaceData,
    active_env_id: Option<&str>,
    collection_vars: &[EnvVariable],
) -> HashMap<String, String> {
    let mut map = HashMap::new();

    for var in &workspace.globals {
        if var.enabled && !var.key.trim().is_empty() {
            let val = if !var.current_value.is_empty() {
                var.current_value.clone()
            } else {
                var.initial_value.clone()
            };
            map.insert(var.key.clone(), val);
        }
    }

    for var in collection_vars {
        if var.enabled && !var.key.trim().is_empty() {
            let val = if !var.current_value.is_empty() {
                var.current_value.clone()
            } else {
                var.initial_value.clone()
            };
            map.insert(var.key.clone(), val);
        }
    }

    let env_id = active_env_id.or(workspace.active_environment_id.as_deref());
    if let Some(id) = env_id {
        if let Some(env) = workspace.environments.iter().find(|e| e.id == id) {
            for var in &env.variables {
                if var.enabled && !var.key.trim().is_empty() {
                    let val = if !var.current_value.is_empty() {
                        var.current_value.clone()
                    } else {
                        var.initial_value.clone()
                    };
                    map.insert(var.key.clone(), val);
                }
            }
        }
    }

    map
}

fn resolve_dynamic_var(name: &str) -> Option<String> {
    match name {
        "$guid" | "$randomUUID" => Some(Uuid::new_v4().to_string()),
        "$timestamp" => Some(Utc::now().timestamp().to_string()),
        "$isoTimestamp" => Some(Utc::now().to_rfc3339()),
        "$randomInt" => {
            let n: u32 = rand::thread_rng().gen_range(0..=1000);
            Some(n.to_string())
        }
        "$randomBoolean" => {
            let b: bool = rand::thread_rng().gen();
            Some(b.to_string())
        }
        "$randomEmail" => {
            let n: u32 = rand::thread_rng().gen_range(1000..99999);
            Some(format!("user{}@example.com", n))
        }
        _ => None,
    }
}

/// Interpolate `{{variable}}` placeholders in a string (supports up to 3 nested passes).
pub fn interpolate(input: &str, vars: &HashMap<String, String>) -> String {
    let re = Regex::new(r"\{\{([^{}]+)\}\}").expect("valid regex");
    let mut current = input.to_string();

    for _ in 0..3 {
        let mut changed = false;
        let next = re
            .replace_all(&current, |caps: &regex::Captures| {
                let raw_name = caps[1].trim();
                if let Some(dyn_val) = resolve_dynamic_var(raw_name) {
                    changed = true;
                    dyn_val
                } else if let Some(val) = vars.get(raw_name) {
                    changed = true;
                    val.clone()
                } else {
                    caps[0].to_string()
                }
            })
            .to_string();
        current = next;
        if !changed {
            break;
        }
    }

    current
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_interpolate_basic_and_nested() {
        let mut vars = HashMap::new();
        vars.insert("host".to_string(), "https://api.example.com".to_string());
        vars.insert("version".to_string(), "v2".to_string());
        vars.insert("baseUrl".to_string(), "{{host}}/{{version}}".to_string());

        let result = interpolate("{{baseUrl}}/users?id={{$randomInt}}&missing={{unknown}}", &vars);
        assert!(result.starts_with("https://api.example.com/v2/users?id="));
        assert!(result.ends_with("&missing={{unknown}}"));
    }
}
