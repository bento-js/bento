## 0.2.0 (2026-12-04)

### Breaking Changes

#### Adopt Node's permission model

`bento run` is now unrestricted unless the command passes `--permission`, and Node's flags say what a restricted launch may do: `--allow-fs-read`, `--allow-fs-write`, `--allow-env`, `--allow-net`, `--allow-child-process`, `--allow-worker`, `--allow-addons`, `--allow-wasi`, `--allow-ffi`, `--allow-inspector`, `--allow-openssl-store`, `--allow-fs-vfs`, and Bento's `--allow-language-model`. Denials throw Node's `ERR_ACCESS_DENIED` and `ERR_DLOPEN_DISABLED` errors, `process.permission.has()` and `drop()` work as in Node, system information is always available, and guest code may start subprocesses. As in Node 26, a worker of a restricted launch may read everything beneath the working directory, so `--allow-worker` allows reading that tree.

Breaking: `--allow-read`, `--allow-write`, `--allow-net=HOST`, `--allow-addons=PATH`, and `--allow-language-model=BOOL` are gone; rewrite commands with the table in the Running with Bento guide, and add `--permission` to any command that relied on a bare `bento run` to contain code. Nested launches read their ceiling from `BENTO_PERMISSION_CEILING`. Rust hosts pass a `Permissions` value to `RuntimeConfig::new`, which replaces `Grants`, `GrantRequest`, and `RuntimeConfig.grants`.

#### Remove the built-in task runner

`bento run <path>` now always runs the source file at that path: it no longer looks up the top-level `tasks` field of `package.json`, and `bento run dev` reports `no script file at …` unless a file named `dev` exists. Move tasks to your package manager's `scripts` or the task runner you prefer, and have it call `bento run` for each source file. A `tasks` field left in `package.json` is ignored rather than validated. `BENTO_ENV_FILE_KEYS` is no longer set or read, so every variable a launch inherits overrides its `.env` files. Permission flags and an inherited `BENTO_PERMISSION_CEILING` are now checked before the script is looked up, and the `bento_task` crate and the target-selection API of `bento_workspace` are gone.
