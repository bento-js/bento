use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

use crate::error::CliError;
use crate::permission_flags::{PermissionError, PermissionFlags};
use crate::process_environment;
use bento_host::{
    CEILING_ENV, PathPattern, Permission, PermissionSet, Permissions, canonical_path,
};
use bento_workspace::{LaunchEnvironment, LaunchKind, Project};

/// What a launch settles before it runs its script.
pub(crate) struct Launch {
    pub project: Project,
    pub permissions: Permissions,
    pub environment: LaunchEnvironment,
}

impl Launch {
    /// Resolves `flags` within the ceiling an invoking launch handed down, then finds the
    /// project enclosing `script` and loads its environment files beneath the environment
    /// `bento` was started with. The flags and the ceiling are checked first, so a malformed
    /// flag, a flag that asks for more than the ceiling, or an unreadable ceiling fails before
    /// anything looks at the script or its project. A restricted launch may read `script`
    /// without a flag.
    pub(crate) fn prepare(
        script: &Path,
        flags: &PermissionFlags,
        invocation_directory: &Path,
        kind: LaunchKind,
    ) -> Result<Launch, CliError> {
        let requested = flags.requested(invocation_directory)?;
        if let Some(warning) = flags.comma_warning() {
            eprintln!("warning: {warning}");
        }
        let mut inherited = process_environment::read()?;
        let ceiling = take_ceiling(&mut inherited)?;
        if let (Some(allowed), Some(ceiling)) = (&requested, &ceiling) {
            within(allowed, ceiling)?;
        }
        let project = Project::for_script(script)?;
        let permissions = match requested {
            None => ceiling.unwrap_or_else(Permissions::unrestricted),
            Some(allowed) => restricted(allowed, ceiling.as_ref(), script)?,
        };
        let environment = LaunchEnvironment::load(project.root(), inherited, kind)?;
        Ok(Launch { project, permissions, environment })
    }
}

/// Removes the permissions an invoking launch handed down from `environment` and returns them.
fn take_ceiling(
    environment: &mut BTreeMap<String, String>,
) -> Result<Option<Permissions>, PermissionError> {
    let ceiling = environment.remove(CEILING_ENV);
    Ok(ceiling.map(|value| Permissions::from_ceiling_value(&value)).transpose()?)
}

/// Fails when `allowed` asks for more than `ceiling` holds.
fn within(allowed: &PermissionSet, ceiling: &Permissions) -> Result<(), PermissionError> {
    match ceiling.excess(allowed) {
        Some(excess) => {
            let limit = ceiling.describe(excess.permission);
            Err(PermissionError::Excess { excess, limit })
        }
        None => Ok(()),
    }
}

/// The permissions of a launch restricted to `allowed` under `ceiling`, which holds all of
/// them. The launch may also read `entry`, the script it runs, unless its ceiling may not.
fn restricted(
    allowed: PermissionSet,
    ceiling: Option<&Permissions>,
    entry: &Path,
) -> Result<Permissions, PermissionError> {
    let permissions = Permissions::restricted(allowed);
    let entry = canonical_path(entry)
        .map_err(|source| PermissionError::Entry { path: entry.to_owned(), source })?;
    if ceiling.is_none_or(|ceiling| ceiling.holds_path(Permission::FsRead, &entry)) {
        return Ok(permissions.reading(PathPattern::Exact(entry)));
    }
    Ok(permissions)
}

/// The environment a runtime instance of `environment`'s launch starts with under
/// `permissions`, and the names in it that the instance keeps whatever they say: the values
/// Bento prepared, as Node keeps its `--env-file` values. Where an inherited value overrides a
/// prepared one the permissions would remove, the prepared value takes its place again, so
/// that only the inherited value is removed.
pub(crate) fn guest_environment(
    environment: LaunchEnvironment,
    permissions: &Permissions,
) -> (BTreeMap<String, String>, BTreeSet<String>) {
    let prepared = environment.prepared_values();
    let kept: BTreeSet<String> = prepared.keys().cloned().collect();
    let restored: Vec<(String, String)> = prepared
        .iter()
        .filter(|(name, _)| permissions.removes_variable(name))
        .map(|(name, value)| (name.clone(), value.clone()))
        .collect();
    let mut vars = environment.into_vars();
    vars.extend(restored);
    (vars, kept)
}
