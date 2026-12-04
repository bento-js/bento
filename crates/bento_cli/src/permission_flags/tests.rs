use std::fs;
use std::iter;
use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};

use clap::Parser;
use tempfile::TempDir;

use bento_host::{EnvPattern, PathPattern, PermissionSet, Scope};

use super::PermissionFlags;

const BOOLEAN_FLAGS: [&str; 10] = [
    "--allow-net",
    "--allow-child-process",
    "--allow-worker",
    "--allow-addons",
    "--allow-wasi",
    "--allow-ffi",
    "--allow-inspector",
    "--allow-openssl-store",
    "--allow-fs-vfs",
    "--allow-language-model",
];

#[derive(Parser)]
struct Flags {
    #[command(flatten)]
    permissions: PermissionFlags,
}

/// `words` parsed as the permission flags of a `bento run` command line.
fn parsed(words: &[&str]) -> PermissionFlags {
    Flags::try_parse_from(iter::once("bento").chain(words.iter().copied())).unwrap().permissions
}

/// What `flags`, after `--permission`, ask for in a launch started in `directory`.
fn restricted_by(directory: &Path, flags: &[&str]) -> PermissionSet {
    let words = [&["--permission"], flags].concat();
    parsed(&words).requested(directory).unwrap().expect("--permission asks for a set")
}

/// A project directory holding `data/inner/entry.txt` and `db/`, and its canonical path,
/// which is how permissions name it.
fn project() -> (TempDir, PathBuf) {
    let directory = tempfile::tempdir().unwrap();
    fs::create_dir_all(directory.path().join("data/inner")).unwrap();
    fs::write(directory.path().join("data/inner/entry.txt"), "").unwrap();
    fs::create_dir_all(directory.path().join("db")).unwrap();
    let root = directory.path().canonicalize().unwrap();
    (directory, root)
}

/// The prefix pattern a directory's value names: the directory and everything beneath it.
fn beneath(directory: &Path) -> PathPattern {
    PathPattern::prefix(format!("{}/", directory.display()))
}

#[test]
fn without_permission_a_launch_asks_for_nothing_of_its_own() {
    let (_directory, root) = project();

    assert_eq!(parsed(&[]).requested(&root).unwrap(), None);
}

#[test]
fn permission_alone_allows_nothing() {
    let (_directory, root) = project();

    assert_eq!(restricted_by(&root, &[]), PermissionSet::default());
}

#[test]
fn each_boolean_flag_allows_exactly_its_own_permission() {
    let (_directory, root) = project();

    for flag in BOOLEAN_FLAGS {
        let mut expected = PermissionSet::default();
        let allowed = match flag {
            "--allow-net" => &mut expected.net,
            "--allow-child-process" => &mut expected.child_process,
            "--allow-worker" => &mut expected.worker,
            "--allow-addons" => &mut expected.addons,
            "--allow-wasi" => &mut expected.wasi,
            "--allow-ffi" => &mut expected.ffi,
            "--allow-inspector" => &mut expected.inspector,
            "--allow-openssl-store" => &mut expected.openssl_store,
            "--allow-fs-vfs" => &mut expected.fs_vfs,
            "--allow-language-model" => &mut expected.language_model,
            other => unreachable!("{other} is not a boolean flag"),
        };
        *allowed = true;

        assert_eq!(restricted_by(&root, &[flag]), expected, "{flag}");
    }
}

#[test]
fn flags_may_be_repeated() {
    let (_directory, root) = project();

    let permissions = restricted_by(&root, &["--permission", "--allow-net", "--allow-net"]);

    assert_eq!(permissions, PermissionSet { net: true, ..PermissionSet::default() });
}

/// The temporary directory is reached through a symlink, such as `/var` on macOS, so its own
/// path is not its canonical one.
#[test]
fn path_values_resolve_from_the_invocation_directory_to_real_locations() {
    let (directory, root) = project();
    symlink(root.join("data"), root.join("linked-data")).unwrap();
    let through_link = format!("--allow-fs-read={}", directory.path().join("db").display());
    let flags = [
        "--allow-fs-read=../linked-data",
        &through_link,
        "--allow-fs-read",
        "inner/entry.txt",
        "--allow-fs-read=../missing",
        "--allow-fs-write=../build/*",
        "--allow-fs-write=../dist-*ignored",
    ];

    let permissions = restricted_by(&directory.path().join("data"), &flags);

    let expected = PermissionSet {
        fs_read: Scope::only([
            beneath(&root.join("data")),
            beneath(&root.join("db")),
            PathPattern::Exact(root.join("data/inner/entry.txt")),
            PathPattern::Exact(root.join("missing")),
        ]),
        fs_write: Scope::only([
            beneath(&root.join("build")),
            PathPattern::Prefix { prefix: root.join("dist-"), ignored: "ignored".into() },
        ]),
        ..PermissionSet::default()
    };
    assert_eq!(permissions, expected);
}

#[test]
fn a_star_allows_every_path_or_variable() {
    let (_directory, root) = project();
    let flags = ["--allow-fs-read=*", "--allow-fs-read=data", "--allow-fs-write", "*"];

    let permissions = restricted_by(&root, &[&flags[..], &["--allow-env=*"]].concat());

    let expected = PermissionSet {
        fs_read: Scope::All,
        fs_write: Scope::All,
        env: Scope::All,
        ..PermissionSet::default()
    };
    assert_eq!(permissions, expected);
}

#[test]
fn environment_values_are_comma_separated_and_repeatable_and_skip_empty_items() {
    let (_directory, root) = project();

    let permissions = restricted_by(&root, &["--allow-env=PORT,,HOST", "--allow-env", "APP_*"]);

    let names = ["PORT", "HOST", "APP_*"].map(|name| EnvPattern::parse(name).unwrap());
    assert_eq!(permissions, PermissionSet { env: Scope::only(names), ..PermissionSet::default() });
}

#[test]
fn a_comma_in_a_lone_path_value_stays_part_of_one_path() {
    let (_directory, root) = project();
    let one_path = Scope::only([PathPattern::Exact(root.join("data,db"))]);

    let read = restricted_by(&root, &["--allow-fs-read=data,db"]);
    let write = restricted_by(&root, &["--allow-fs-write=data,db"]);

    assert_eq!(read, PermissionSet { fs_read: one_path.clone(), ..PermissionSet::default() });
    assert_eq!(write, PermissionSet { fs_write: one_path, ..PermissionSet::default() });
}

/// As in Node, the script a launch runs counts as one more `--allow-fs-read` value, so only
/// `--allow-fs-write` given once warns.
#[test]
fn only_a_lone_comma_separated_write_value_warns() {
    let warning = |words: &[&str]| parsed(&[&["--permission"], words].concat()).comma_warning();

    let write = warning(&["--allow-fs-write=data,db"]).expect("a lone write value warns");

    assert!(write.starts_with("The --allow-fs-write CLI flag has changed."), "{write}");
    assert_eq!(warning(&["--allow-fs-read=data,db"]), None);
    assert_eq!(warning(&["--allow-fs-write=data,db", "--allow-fs-write=data,db"]), None);
    assert_eq!(warning(&["--allow-fs-write=data"]), None);
}
