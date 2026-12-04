//! What `bento run` reports for the permission flags it rejects, the warning Node gives for a
//! comma in a path value, and how `--help` lists the flags. What each accepted flag asks for is
//! tested beside `PermissionFlags` itself.

mod support;

use std::os::unix::fs::symlink;
use std::process::Output;

use serde_json::json;

use support::{TempProject, stderr, stdout};

const COMMA_WARNING: &str = " CLI flag has changed. Passing a comma-separated list of paths is no longer valid. Documentation can be found at https://nodejs.org/api/permissions.html#file-system-permissions";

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

/// A project whose `show.mjs` prints `ran`.
fn project() -> TempProject {
    let temp = TempProject::new(json!({ "type": "module" }));
    temp.write("data/.keep", "");
    temp.write("show.mjs", "console.log('ran');\n");
    temp
}

/// Runs `bento <arguments>` and asserts that it failed with status 1 before the script ran.
fn rejected(temp: &TempProject, arguments: &[&str]) -> String {
    let output: Output = temp.bento(arguments).output().unwrap();
    assert_eq!(output.status.code(), Some(1), "{arguments:?}: {}", stderr(&output));
    assert_eq!(stdout(&output), "", "{arguments:?} ran the script");
    stderr(&output)
}

#[test]
fn allow_flags_without_permission_fail_before_anything_runs() {
    let temp = project();
    let value_flags = ["--allow-fs-read=.", "--allow-fs-write=*", "--allow-env=PORT"];

    for flag in value_flags.into_iter().chain(BOOLEAN_FLAGS) {
        let message = rejected(&temp, &["run", flag, "show.mjs"]);

        assert_eq!(message, "error: --permission is required\n", "{flag}");
    }
}

#[test]
fn a_value_flag_without_a_value_requires_an_argument() {
    let temp = project();

    for flag in ["--allow-fs-read", "--allow-fs-write", "--allow-env"] {
        let expected = format!("error: {flag} requires an argument\n");
        assert_eq!(rejected(&temp, &["run", "--permission", flag]), expected);
        for next in ["--allow-net", "-x", "-", "--unknown", "--"] {
            assert_eq!(
                rejected(&temp, &["run", "--permission", flag, next, "show.mjs"]),
                expected,
                "{flag} {next}"
            );
        }

        let empty = format!("{flag}=");
        let message = rejected(&temp, &["run", "--permission", &empty, "show.mjs"]);
        assert_eq!(message, format!("error: {flag}= requires an argument\n"));
    }

    let output = temp.bento(&["run", "--permission", "show.mjs", "--allow-fs-read", "-x"]).output();
    let output = output.unwrap();
    assert!(output.status.success(), "the script's own words: {}", stderr(&output));
    assert_eq!(stdout(&output), "ran\n");
}

#[test]
fn an_environment_value_of_any_other_form_is_rejected() {
    let temp = project();

    for value in ["A*B", "A=B", "*PORT", "PORT,A=B"] {
        let flag = format!("--allow-env={value}");
        let message = rejected(&temp, &["run", "--permission", &flag, "show.mjs"]);

        assert_eq!(
            message,
            "error: --allow-env must be '*', a variable name, or a variable name prefix followed by '*'\n",
            "{flag}"
        );
    }
}

#[test]
fn boolean_flags_reject_a_value_and_name_the_flag() {
    let temp = project();
    let with_values = [
        "--allow-net=127.0.0.1:3000",
        "--allow-addons=./node_modules",
        "--allow-language-model=false",
    ];
    let every_flag = BOOLEAN_FLAGS.map(|flag| format!("{flag}=true"));

    for flag in with_values.iter().copied().chain(every_flag.iter().map(String::as_str)) {
        let message = rejected(&temp, &["run", "--permission", flag, "show.mjs"]);

        let name = flag.split_once('=').unwrap().0;
        assert!(message.contains(&format!("'{name}'")), "{flag}: {message}");
    }
    let message = rejected(&temp, &["run", "--permission=true", "show.mjs"]);
    assert!(message.contains("'--permission'"), "{message}");
}

#[test]
fn bento_s_earlier_flags_are_unknown_options() {
    let temp = project();

    for flag in ["--allow-read", "--allow-read=.", "--allow-write=db"] {
        let message = rejected(&temp, &["run", "--permission", flag, "show.mjs"]);

        let name = flag.split('=').next().unwrap();
        assert!(message.contains(&format!("unexpected argument '{name}")), "{flag}: {message}");
    }
}

#[test]
fn a_comma_in_a_lone_write_value_warns_and_the_script_still_runs() {
    let temp = project();
    let run = |flags: &[&str]| {
        let arguments = [&["run", "--permission"], flags, &["show.mjs"]].concat();
        let output = temp.bento(&arguments).output().unwrap();
        assert!(output.status.success(), "{flags:?}: {}", stderr(&output));
        assert_eq!(stdout(&output), "ran\n");
        stderr(&output)
    };

    let write = "--allow-fs-write=data,db";

    assert_eq!(run(&[write]), format!("warning: The --allow-fs-write{COMMA_WARNING}\n"));
    assert_eq!(run(&[write, write]), "", "--allow-fs-write given twice, as Node counts it");
    assert_eq!(run(&["--allow-fs-read=data,db"]), "", "the script counts as a read value");
}

#[test]
fn a_path_that_cannot_be_resolved_names_the_flag_and_value() {
    let temp = project();
    symlink("loop", temp.path("loop")).unwrap();

    let message = rejected(&temp, &["run", "--permission", "--allow-fs-write=loop/db", "show.mjs"]);

    assert!(message.starts_with("error: "), "{message}");
    assert!(message.contains("--allow-fs-write=loop/db"), "{message}");
}

#[test]
fn help_lists_the_permission_flags_under_their_own_heading() {
    let temp = project();

    let output = temp.bento(&["run", "--help"]).output().unwrap();

    assert_eq!(output.status.code(), Some(0));
    let help = stdout(&output);
    let (_, permissions) = help.split_once("\nPermissions:\n").expect("a Permissions heading");
    let flags = ["--permission", "--allow-fs-read", "--allow-fs-write", "--allow-env"];
    for flag in flags.into_iter().chain(BOOLEAN_FLAGS) {
        assert!(permissions.contains(flag), "{flag} is not under Permissions: {help}");
    }
    assert!(described(permissions, "--allow-child-process").contains("full authority"), "{help}");
    assert!(
        described(permissions, "--allow-addons").contains("outside every permission"),
        "{help}"
    );
}

/// The help text beside `flag` in `options`, a help section listing one option per line or
/// with its description on the lines after it.
fn described<'a>(options: &'a str, flag: &str) -> String {
    let mut lines = options.lines().skip_while(|line| !line.trim_start().starts_with(flag));
    let first = lines.next().unwrap_or_else(|| panic!("{flag} is not listed: {options}"));
    let rest = lines.take_while(|line| !line.trim_start().starts_with('-'));
    [first].into_iter().chain(rest).collect::<Vec<&'a str>>().join(" ")
}
