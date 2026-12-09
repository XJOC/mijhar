//! Running a copy of `scripts/metabase-export.sh` against a folder that
//! stands in for Metabase, with no network.

use std::error::Error;
use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use serde_json::json;

type TestResult<T> = Result<T, Box<dyn Error>>;

/// Copies the script and its filter into `dir/scripts`.
pub fn copy_script(dir: &Path) -> TestResult<PathBuf> {
    let from = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../scripts");
    let to = dir.join("scripts");
    fs::create_dir(&to)?;
    for name in ["metabase-export.sh", "metabase-export.jq"] {
        fs::copy(from.join(name), to.join(name))?;
    }
    Ok(to.join("metabase-export.sh"))
}

/// A folder that stands in for Metabase: curl reads file:// URLs. The
/// dashboard
/// list stays empty and is read from `api/dashboard-list` by the curl shim,
/// as `api/dashboard` cannot be both that list and the folder of single
/// dashboards. Returns the `api` folder.
pub fn fake_metabase(dir: &Path) -> TestResult<PathBuf> {
    let api = dir.join("metabase/api");
    fs::create_dir_all(api.join("field"))?;
    fs::create_dir(api.join("table"))?;
    fs::write(api.join("dashboard-list"), "[]")?;
    fs::write(api.join("database"), r#"{"data": [], "total": 0}"#)?;
    // No `notification` file: that route answers 404, as before 0.53.
    fs::write(api.join("alert"), "[]")?;
    fs::write(api.join("pulse"), "[]")?;
    let collections = json!([
        {"id": "root", "name": "Our analytics"},
        {"id": 5, "name": "Sales", "location": "/", "personal_owner_id": 3}
    ]);
    fs::write(api.join("collection"), collections.to_string())?;
    Ok(api)
}

/// Runs the script against the folder `fake_metabase` made in `dir`.
pub fn export(script: &Path, dir: &Path, secret: &str) -> TestResult<Output> {
    let url = format!("file://{}", dir.join("metabase").display());
    let path = curl_shim(dir)?;
    run(
        script,
        &[
            ("METABASE_URL", &url),
            ("METABASE_SESSION", secret),
            ("PATH", &path),
        ],
    )
}

/// Runs the script with `PATH` and the given variables only.
pub fn run(script: &Path, vars: &[(&str, &str)]) -> TestResult<Output> {
    let path = std::env::var_os("PATH").unwrap_or_default();
    Ok(Command::new("bash")
        .arg(script)
        .env_clear()
        .env("PATH", path)
        .envs(vars.iter().copied())
        .output()?)
}

/// Puts a `curl` in front of the real one that reads the dashboard list
/// from `api/dashboard-list`: on disk, `api/dashboard` cannot be both that
/// list and the folder of single dashboards. The same for
/// `api/table/<id>/query_metadata`, read from `api/table/<id>`. A status
/// request for a file that is not there prints 404, as Metabase answers a
/// route it lacks. Returns the `PATH` to run with.
fn curl_shim(dir: &Path) -> TestResult<String> {
    let path = std::env::var_os("PATH").unwrap_or_default();
    let real = std::env::split_paths(&path)
        .map(|d| d.join("curl"))
        .find(|c| c.is_file())
        .ok_or("curl is not on PATH")?;
    let bin = dir.join("bin");
    fs::create_dir_all(&bin)?;
    let shim = format!(
        "#!/bin/bash\nargs=(\"$@\")\nlast=$(($# - 1))\n\
         case ${{args[$last]}} in */api/dashboard) args[$last]=${{args[$last]}}-list ;; \
         */query_metadata) args[$last]=${{args[$last]%/query_metadata}} ;; esac\n\
         if [[ \"$*\" == *--write-out* && ! -f ${{args[$last]#file://}} ]]; then printf 404; exit 0; fi\n\
         exec '{}' \"${{args[@]}}\"\n",
        real.display()
    );
    fs::write(bin.join("curl"), shim)?;
    fs::set_permissions(bin.join("curl"), fs::Permissions::from_mode(0o755))?;
    Ok(format!("{}:{}", bin.display(), path.to_string_lossy()))
}
