# Remix 3 Guest Book

A small [Remix 3](https://remix.run) guest book that runs TypeScript directly on Node.js with no bundler. It follows the layout and conventions of the official [bookstore demo](https://github.com/remix-run/remix/tree/main/demos/bookstore) and the `remix new` starter. Server modules load through [`remix/node-tsx`](https://api.remix.run/api/remix/node-tsx/overview), and [`remix/assets`](https://api.remix.run/api/remix/assets/overview) compiles browser modules on demand.

| Runtime | Package manager | Database      | Toolchain                                                                                         |
| ------- | --------------- | ------------- | ------------------------------------------------------------------------------------------------- |
| Node.js | pnpm            | `node:sqlite` | [Oxc](https://oxc.rs/) (`oxc-transform` via `remix/assets` & `remix/node-tsx`, `oxfmt`, `oxlint`) |

## Getting Started

```sh
pnpm install
node --run db:migrate   # create and migrate the SQLite database
node --run dev          # start the dev server on http://localhost:1612
```

## Configuration

The app and the `remix db` CLI read the same environment variables:

| Variable       | Default      | Used by                                                |
| -------------- | ------------ | ------------------------------------------------------ |
| `DATABASE_URL` | `db/data.db` | `app/env.ts` and `db.adapter.filename` in `remix.json` |
| `PORT`         | `1612`       | `server.ts` and `server.embedded.ts`                   |

Relative database paths resolve from the project root. If you change the default, change it in both `app/env.ts` and `remix.json`.

## Commands

```sh
node --run dev          # dev server; node --watch restarts it on file changes
node --run start        # production-mode server (minified, fingerprinted assets)
node --run test         # remix test (server tests use an in-memory database)
node --run db:migrate   # apply pending migrations
node --run db:rollback  # revert the latest migration
node --run db:status    # list applied and pending migrations
node --run db:reset     # wipe the database and re-run all migrations
node --run fmt          # format with Oxfmt
node --run lint         # lint with Oxlint
node --run check        # check formatting, linting, and typechecking
node --run check:fix    # format, lint, and typecheck
node --run typecheck    # tsrs
```

`npx remix doctor` checks that every route map has its controller, and `npx remix routes` prints the route tree with each owner.

## Running with Bento

[Bento](https://github.com/markmals/bento) runs the same TypeScript source directly, without `--import remix/node-tsx`. Bento runs source files only, so this copy coordinates its workflow with [Mise](https://mise.jdx.dev): `mise.toml` defines tasks that call `bento` and the package tools. The Node `scripts` above stay as they are, and Bento never runs them.

```sh
bento install --frozen-lockfile
mise run dev          # migrate, then serve server.ts and restart it on changes
mise run start        # serve server.ts
mise run check        # check formatting, linting, and typechecking
```

- `bento install --frozen-lockfile` installs `dependencies` and `devDependencies` exactly as `pnpm-lock.yaml` locks them, with the pnpm 12 toolchain that `devEngines` declares, and leaves the lockfile unchanged. pnpm and Node must be on `PATH` to install.
- `mise run dev` runs the `db:migrate` task, then `bento run --watch server.ts`. Watch mode sets `NODE_ENV=development` unless the environment or `.env` already sets it, so assets keep their source paths and come with source maps. Editing a module the server imports, such as `app/actions/guest-book/page.tsx`, or a browser module under `app/actions/public/` restarts the server, and the next request shows the change. Saving an entry writes the database, which never restarts the server, and entries survive restarts. A syntax error is reported at its line, and the server stays down until you fix it.
- `mise run start` runs `bento run server.ts`. Anything other than `NODE_ENV=development` serves minified assets under fingerprinted URLs, as `node --run start` does. Create the database first with `mise run db:migrate`, or let `dev` do it.
- `mise run test`, `fmt`, `lint`, `typecheck`, `check:fix`, and the `db:*` tasks run the same package tools as the Node scripts above. `check` runs `oxfmt --check`, `oxlint`, and `tsrs` in order and stops at the first that fails; `check:fix` runs `oxfmt`, `oxlint --fix`, and `tsrs` in order.

Mise is this project's choice, not Bento's: Bento reads no task configuration, and any task runner, or the commands typed by hand, works the same way:

```sh
pnpm exec remix db migrate
bento run --watch server.ts
```

Running the server needs only Bento, not Node, Bun, Deno, or pnpm. Launch it without `NODE_PATH` set: the native Oxc resolver that `remix/assets` loads reads `NODE_PATH` from the Bento process and would look for packages outside the project.

Ctrl-C reaches the server however you start it. `server.ts` hears it itself: it closes its server and database and exits with `0`, and `bento` exits with that code.

Bento loads `.env`, then `.env.<mode>`, then `.env.local` from the project root, beneath variables you set yourself. Only `bento` reads these files: `remix db migrate` and the other package tools see just the environment you start them with. `mise run dev` therefore migrates the `DATABASE_URL` you set, or the default `db/data.db`, while the watch launch selects the `development` mode and also reads `.env.development`. With `PORT` in `.env` and `DATABASE_URL` in `.env.development`, migrate the database `.env.development` names yourself; `dev` then serves on the `.env` port from that database:

```sh
DATABASE_URL=db/development.db mise run db:migrate
mise run dev
```

Without permission flags, Bento runs the app unrestricted, as Node does. Running code you do not trust requires `--permission`, which denies everything its `--allow-*` flags do not allow. These flags give the app exactly what it uses:

```sh
bento run --permission --allow-fs-read='*' --allow-fs-write=./db --allow-net --allow-env=PORT,DATABASE_URL,NODE_ENV --allow-addons --watch server.ts
```

| Flag                                     | Why                                                                                                 |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `--permission`                           | Restricts the launch to the flags below                                                             |
| `--allow-fs-read='*'`                    | Source, configuration, `node_modules`, and ancestors' `node_modules`, which `remix/assets` searches |
| `--allow-fs-write=./db`                  | The SQLite database and its journal files                                                           |
| `--allow-net`                            | Listening on `PORT`                                                                                 |
| `--allow-env=PORT,DATABASE_URL,NODE_ENV` | The variables in [Configuration](#configuration) and the asset mode, when you set them yourself     |
| `--allow-addons`                         | The native Oxc and Lightning CSS compilers that `remix/assets` loads                                |

With only `--allow-fs-read=.`, the asset pipeline's search outside the project is denied and the server does not start. Without `--allow-addons`, startup fails with `ERR_DLOPEN_DISABLED` before any native code loads. A `DATABASE_URL` outside `./db` needs its own `--allow-fs-write`. Values from `.env` files stay visible without `--allow-env`; the flag keeps the ones you export. Native addons run as native code in the Bento process, outside the reach of every other permission, so allow them only for dependencies you trust.

Permissions restrict the code `bento` runs, not the commands around it. Package tools such as `remix db migrate`, `oxfmt`, `oxlint`, and `tsrs` run from `node_modules/.bin` under Node, as they do with `node --run`, so the tasks that run them need Node on `PATH` but no permission flags. `mise.toml` puts `node_modules/.bin` on their `PATH`.

Under Bento, `server.ts` stores entries with `node:sqlite` through `remix/data-table/sqlite`, the same as under Node. A Rust application embedding Bento runs `server.embedded.ts` instead: it serves the same router, but the embedding host owns the storage and exposes it through a private `host:guestbook` module, so this entrypoint never opens a SQLite file. The stock `bento` CLI does not provide that module, so `bento run server.embedded.ts` fails to resolve it.

## Project Layout

- `app/routes.ts` is the typed route contract. Server code and browser modules both use it to build URLs.
- `app/router.ts` exports `createAppRouter({ guestBook })`, which installs the middleware and maps each route map to its controller. `server.ts` passes in a store over the real database, `server.embedded.ts` passes in the embedding host's store, and tests pass in one over an in-memory database.
- `app/data/guest-book-store.ts` is the storage boundary: a `GuestBookStore` lists every entry oldest first and appends new ones. Entries have the same shape from every store, with `createdAt` as the UTC text SQLite's `CURRENT_TIMESTAMP` produces (`YYYY-MM-DD HH:MM:SS`).
    - `data-table-store.ts` reads and writes the `guest_book` table (`schema.ts`) with `remix/data-table`.
    - `host-store.ts` forwards to `host:guestbook` (declared in `host-guestbook.d.ts`) and converts its RFC 3339 timestamps with `created-at.ts`.
- `app/actions/` mirrors the route map:
    - `controller.ts` owns the root leaves (the `/assets/*` handler).
    - `guest-book/controller.tsx` owns `routes.guestBook`. It renders the page from `context.guestBook`, validates submissions with `schema.ts`, re-renders invalid submissions with field errors (`400`), and redirects with `303` after a successful save.
    - Route-local UI (`page.tsx`, `entry-list.tsx`, `sign-form.tsx`) lives next to its controller.
- Colocated `public/` directories hold browser-reachable source. `remix.json` serves only those files plus `app/routes.ts`.
    - `app/actions/public/` contains the browser runtime entry and the preflight stylesheet.
    - `app/actions/guest-book/public/` contains the hydrated `MessageField` (character counter) and the `SignButton` (pending state).
    - `app/ui/public/` contains the design tokens (`theme.tsx`) and the app-owned style mixins `button()`, `inputStyle`, and the field group styles. They replace the styled modules that `@remix-run/ui` removed.
- `app/ui/document.tsx` is the shared HTML document. It renders the theme, the stylesheet, the import map, and the module script.
- `db/migrations/` holds the SQL migrations that `remix db` applies.
