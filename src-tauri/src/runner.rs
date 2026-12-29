use crate::cookies::merge_cookies;
use crate::http_client::execute_request;
use crate::models::{
    ApiRequest, CollectionItem, RunnerConfig, RunnerItemResult, RunnerSummary, WorkspaceData,
};
use crate::scripting::{apply_variable_updates, run_script};
use crate::variables::build_variable_map;
use std::time::{Duration, Instant};

fn collect_requests(items: &[CollectionItem], out: &mut Vec<ApiRequest>) {
    for item in items {
        match item {
            CollectionItem::Request { request, .. } => out.push(request.clone()),
            CollectionItem::Folder { items, .. } => collect_requests(items, out),
        }
    }
}

pub async fn execute_collection_run(
    config: &RunnerConfig,
    workspace: &mut WorkspaceData,
) -> Result<RunnerSummary, String> {
    let collection = workspace
        .collections
        .iter()
        .find(|c| c.id == config.collection_id)
        .cloned()
        .ok_or_else(|| "Collection not found".to_string())?;

    let mut requests = Vec::new();
    collect_requests(&collection.items, &mut requests);
    if requests.is_empty() {
        return Err("Collection has no requests to run.".to_string());
    }

    let iterations = config.iterations.clamp(1, 50);
    let mut results = Vec::new();
    let mut passed_tests = 0usize;
    let mut failed_tests = 0usize;
    let run_start = Instant::now();

    'outer: for iter_idx in 1..=iterations {
        for req in &requests {
            // 1. Pre-request script
            if !req.pre_request_script.trim().is_empty() {
                let pre_out = run_script(
                    &req.pre_request_script,
                    workspace,
                    config.active_environment_id.as_deref(),
                    &collection.variables,
                    req,
                    None,
                );
                apply_variable_updates(
                    workspace,
                    config.active_environment_id.as_deref(),
                    &pre_out,
                );
            }

            // 2. Execute HTTP request
            let vars = build_variable_map(
                workspace,
                config.active_environment_id.as_deref(),
                &collection.variables,
            );
            let stored_cookies = workspace.cookies.clone();
            let ssl_verify = workspace.settings.ssl_verification;
            let default_protocol = workspace.settings.default_protocol.clone();

            match execute_request(req, &vars, &stored_cookies, ssl_verify, &default_protocol).await {
                Ok((resp, captured_cookies)) => {
                    if !captured_cookies.is_empty() {
                        merge_cookies(&mut workspace.cookies, &captured_cookies);
                    }

                    // 3. Post-response script
                    let post_out = run_script(
                        &req.post_response_script,
                        workspace,
                        config.active_environment_id.as_deref(),
                        &collection.variables,
                        req,
                        Some(&resp),
                    );
                    apply_variable_updates(
                        workspace,
                        config.active_environment_id.as_deref(),
                        &post_out,
                    );

                    for t in &post_out.test_results {
                        if t.passed {
                            passed_tests += 1;
                        } else {
                            failed_tests += 1;
                        }
                    }

                    let had_test_fail = post_out.test_results.iter().any(|t| !t.passed);
                    results.push(RunnerItemResult {
                        iteration: iter_idx,
                        request_id: req.id.clone(),
                        request_name: req.name.clone(),
                        method: req.method.clone(),
                        url: resp.resolved_url.clone(),
                        status: Some(resp.status),
                        status_text: Some(resp.status_text.clone()),
                        duration_ms: resp.duration_ms,
                        error: post_out.error,
                        test_results: post_out.test_results,
                    });

                    if config.stop_on_error && (resp.status >= 400 || had_test_fail) {
                        break 'outer;
                    }
                }
                Err(err) => {
                    results.push(RunnerItemResult {
                        iteration: iter_idx,
                        request_id: req.id.clone(),
                        request_name: req.name.clone(),
                        method: req.method.clone(),
                        url: req.url.clone(),
                        status: None,
                        status_text: None,
                        duration_ms: 0,
                        error: Some(err),
                        test_results: Vec::new(),
                    });
                    if config.stop_on_error {
                        break 'outer;
                    }
                }
            }

            if config.delay_ms > 0 {
                tokio::time::sleep(Duration::from_millis(config.delay_ms.min(10_000))).await;
            }
        }
    }

    Ok(RunnerSummary {
        collection_name: collection.name,
        iterations,
        total_requests: results.len(),
        passed_tests,
        failed_tests,
        total_duration_ms: run_start.elapsed().as_millis() as u64,
        results,
    })
}
