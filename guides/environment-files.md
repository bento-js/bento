---
id: guide.environment-files
title: Environment Files
---

# Environment Files

## What it does

Before `bento run` starts a script, it loads the project's `.env` files into that launch's environment, beneath the variables `bento` was started with. Bento reads the files your project already has; nothing needs converting to a Bento-specific format.

[`bento_workspace`](../crates/bento_workspace/src/lib.rs) finds the project and reads its `.env` files. [Proposal 0001](../proposals/0001-embeddable-typescript-runtime.md), [proposal 0002](../proposals/0002-web-prompt-api.md), [proposal 0003](../proposals/0003-node-permission-model.md), and [proposal 0004](../proposals/0004-remove-task-runner.md) record how this behavior was introduced and changed.

The project is the nearest directory, from the script's own directory upward, that holds a `package.json`. Bento reads `.env`, `.env.<mode>`, and `.env.local` from that directory, so running a script from another directory still loads its own project's files. If no `package.json` is found, Bento reports an error.

A launch without permission flags is unrestricted, as in Node, so the script sees the whole prepared environment. A launch with `--permission` removes inherited variables its `--allow-env` flags do not match, as [Environment in a restricted launch](#environment-in-a-restricted-launch) describes. [Running with Bento](running-with-bento.md#control-what-code-may-do) lists the flags.

## How to use it

### Write `.env` files

- Write one `NAME=value` per line. Blank lines and lines starting with `#` are ignored, and `export NAME=value` is accepted.
- Unquoted values are trimmed, and a `#` starts a comment. Quote any value that contains `#`.
- `'single'` and `` `backtick` `` quotes keep everything inside them literally.
- `"double"` quotes understand `\n`, `\r`, `\t`, `\"`, and `\\`. Any other backslash stays as written.
- A quoted value may span several lines.
- Nothing is expanded or executed: `$HOME`, `${HOME}`, `$(command)`, and backticks stay literal text.
- A malformed line stops the launch with the file and line number, as in `.env:2: quoted value is never closed`. The value on that line, and the rest of the file, are never printed, because environment files often hold secrets.

### Mode and precedence

Bento picks the mode once per launch:

1. the `NODE_ENV` in the environment `bento` was started with;
2. otherwise the `NODE_ENV` in `.env`;
3. otherwise the launch default: `development` for `bento run --watch`, and no mode for `bento run`.

Then it builds the environment from these layers, each overriding the ones above it:

| Layer | Source                                            |
| ----- | ------------------------------------------------- |
| 1     | `.env`                                            |
| 2     | `.env.<mode>`, only when there is a mode          |
| 3     | `.env.local`                                      |
| 4     | Variables in the environment `bento` started with |

Missing files are skipped. A `NODE_ENV` set inside `.env.<mode>` or `.env.local` changes that variable but not which files load.

The effective `NODE_ENV` is part of the launch environment. A watch launch gets `NODE_ENV=development` even when the project has no `.env` files at all. The default never replaces a value that you or a file set.

### Start `bento` from another program

Every `bento run` loads the files for itself, whoever starts it: your shell, a package script, a task runner, or a shell script. Every variable the starting program passes counts as one you set and overrides every file, even when that program loaded the value from the same `.env` file. A program that runs `bento run --watch server.ts` with `DATABASE_URL` already in its environment therefore keeps that `DATABASE_URL`, whatever `.env.development` says. To let the mode file decide, do not export the variable to `bento`.

### What the script sees

Loading `.env` files never changes the environment of the process that started Bento or of a Rust host embedding it. An unrestricted script sees the whole prepared environment. A restricted script sees what the next section describes.

Bento reads `.env` files when a launch starts. To pick up a change, restart the launch; watch mode does not reload them.

### Environment in a restricted launch

When a launch with `--permission` starts, Bento removes every variable that `--allow-env` does not match, except:

- the variables Node always keeps because Node and its dependencies read them, such as `PATH`, `HOME`, `TMPDIR`, `TZ`, `LANG`, the `LC_*` locale variables, `NODE_OPTIONS`, and `NODE_PATH`. The full list is Node's, from [`src/permission/env_permission.cc`](https://github.com/nodejs/node/blob/v27.0.0-alpha.0.2.0/src/permission/env_permission.cc) at v27.0.0-alpha.0.2.0;
- the values Bento prepared for the launch: those read from the project's environment files, and the watch-mode `NODE_ENV` default. They are Bento's counterpart of the values Node keeps from the files its `--env-file` option names.

When a variable comes from both an environment file and the inherited environment and `--allow-env` does not match it, the inherited value is removed and the file's value is kept. An inherited `NODE_ENV` is removed unless `--allow-env` matches it, as in Node, though it still chooses the mode file.

`--allow-env` takes `*`, a variable name, or a name prefix followed by `*`, repeated or separated by commas: `--allow-env=PORT,DATABASE_URL` keeps two variables, and `--allow-env='APP_*'` keeps every variable whose name starts with `APP_`.

Reading a removed variable returns `undefined`. The first read of each removed variable emits a process warning with Node's text:

```text
The permission model removed the environment variable "API_TOKEN" at startup. Use --allow-env to manage permissions.
```

Guest code may set, change, and delete any variable while it runs, whether or not `--allow-env` matches it. Those changes affect only that launch's environment, never the `bento` process's own. A subprocess the guest starts receives the guest's environment after the removal.

`process.permission.has("env", "PORT")` answers for one variable. `process.permission.drop("env", "API_TOKEN")` removes that variable from the environment of the thread that calls it for the rest of the run, and `process.permission.drop("env")` removes every variable except the always-kept ones. As in Node, a worker's environment is a copy of its creator's, and a drop in one thread leaves the others' environments alone. A name passed to `drop` cannot contain `*`: `drop("env", "APP_*")` throws a `TypeError` with code `ERR_INVALID_ARG_VALUE`.

## Worked example

The project holds `.env` containing `PORT=1612` and `DATABASE_URL=db/data.db`, and `.env.development` containing `DATABASE_URL=db/development.db`. Nothing is exported:

1. `bento run server.ts` has no mode, because `bento run` has no default and neither your environment nor `.env` sets `NODE_ENV`. The script sees `PORT=1612` and `DATABASE_URL=db/data.db`, and no `NODE_ENV`.
2. `bento run --watch server.ts` selects the `development` mode, loads `.env` and then `.env.development`, and starts the script with `PORT=1612`, `DATABASE_URL=db/development.db`, and `NODE_ENV=development`.
3. `DATABASE_URL=db/mine.db bento run --watch server.ts` keeps `DATABASE_URL=db/mine.db`, because a value you set always beats the files.
4. `NODE_ENV=test bento run server.ts` selects the `test` mode and loads `.env.test` after `.env`, if the project has one.

In the same project, a script `show-env.ts` containing `console.log(process.env.PORT, process.env.DATABASE_URL, process.env.API_TOKEN, process.env.HOME !== undefined)` shows what a restricted launch keeps:

```sh
PORT=3000 API_TOKEN=secret bento run --permission --allow-env=PORT show-env.ts
```

It prints `3000 db/data.db undefined true` and warns that the permission model removed `API_TOKEN`. `--allow-env` matches `PORT`, `DATABASE_URL` comes from `.env`, `API_TOKEN` was inherited and is not matched, and `HOME` is always kept. Without `--permission`, the same command prints `3000 db/data.db secret true`.

## Limits and edge cases

- Bento does not reload `.env` files while a launch runs, including in watch mode.
- A mode is used as part of a file name, so a `NODE_ENV` containing `/` is rejected. An empty `NODE_ENV` that you set means no mode, and Bento leaves it empty.
- Bento needs every environment variable it starts with to be valid UTF-8, and reports the first one that is not by name.
