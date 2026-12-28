# Products of Leyyo

Talked over with the user on 2026-11-15 and put on hold; the work is items common-52 to common-58 (and site-1,
site-2 for the site) of `docs/todo.md`. Applications of Leyyo itself, designed like the impala-rd
ones (backend services and Angular UIs) but built in leyyo on Leyyo's own packages.

## The products and their hosts

The corporate domain is `leyyo.dev` (bought by the user, 2026-11-24); `{domain}` stands for it
below.

| Host                       | Product                                                           | Monorepo      |
| -------------------------- | ----------------------------------------------------------------- | ------------- |
| `{domain}`, `www.{domain}` | site: the corporate pages, tutorials                              | `site`        |
| `docs.{domain}`            | documents per major version (`docs.{domain}/v3/...`)              | `site`        |
| `radar.{domain}`           | radar: notifications about the Leyyo packages a project uses      | `radar-mono`  |
| `market.{domain}`          | market: community plugins and showcase apps                       | `market-mono` |
| `studio.{domain}`          | studio: a project built by drag and drop (a blueprint)            | `studio-mono` |
| `id.{domain}`              | the shared OIDC sign-in of every product; impala-rd's OIDC server |               |
| `api.{domain}`             | the gateway; the backends behind it (`/radar/...`, `/studio/...`) |               |
| `registry.{domain}`        | an own npm registry; only if [56] decides for it                  |               |
| `status.{domain}`          | the status page; later, on infrastructure apart from the products |               |

Every application runs both on its subdomain and under the gateway path, with the base href from
config at runtime (the Angular application rules). The token goes only to `api.{domain}`.

## Sign-in and authorization come from impala-rd

The user, 2026-11-15: the OIDC server and IAM are not written in leyyo; they come from impala-rd.
`id.{domain}` is impala-rd's OIDC server (brokering Google, GitHub and the like), and the
permissions of the products are impala-rd's IAM. The products only use them: `portal-service`
keeps the profile and team data of an account, never its identity or its permissions.

## Repositories (user, 2026-11-15)

One monorepo per product, and one for what they share; not one monorepo for all. In one monorepo
the products would break the `{name}-{role}` naming of the monorepo rules (one `service` and one
`ui` per monorepo), every fix to one product would raise the shared version of all the
applications, and products that move at different speeds would share one check and one CI.

| Monorepo      | Workspaces                                                        | What                                                                                                  |
| ------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `portal-mono` | `portal-types`, `portal-contracts`, `portal-service`, `portal-ng` | the shared base: the package catalog, accounts and teams, the Angular shell (sign-in, header, switch) |
| `radar-mono`  | `radar-types`, `radar-contracts`, `radar-service`, `radar-ui`     | radar                                                                                                 |
| `market-mono` | `market-types`, `market-contracts`, `market-service`, `market-ui` | market                                                                                                |
| `studio-mono` | `studio-types`, `studio-contracts`, `studio-service`, `studio-ui` | studio; its code is written by the generator of leyyo/cli-mono                                        |

- The site is not a monorepo but one project, leyyo/site (`x-site`; the user, 2026-11-18): a static
  site built with Astro and Starlight, published on Cloudflare Workers (static assets), with no server code at
  runtime. Its plan and cards are in `docs/site-home.md`.
- The products depend on `portal-types` and `portal-ng`, never on each other; their links (studio
  to radar, radar to market) go over the API or events.
- `portal` may also be named `platform` or `console`; never `hub`.

## Names

- radar: "it tells you what changed in the packages you use". Alternatives were pulse, beacon,
  sentinel.
- market: plugins and showcase in one; fits paid plugins later. "hub" is taken by
  `@leyyo/app-hub` and the hub areas.
- studio: what it draws is a blueprint. "playbook" is taken: leyyo/playbook-mono holds the full
  example applications, and todo [21] is a written playbook.

## How they work together

- One package catalog, made once: name, purpose, peers, area, kind (matching the kinds of the
  `leyyo` CLI). radar reads it for compatibility, studio for its palette, the site for its
  reference pages, market for its categories.
- One account: the same sign-in at `id.{domain}` for every product.
- studio and the CLI share one generator: a blueprint is a manifest that `leyyo new` /
  `leyyo generate` turn into code (a zip from studio, or `leyyo new --from <blueprint-id>`); two
  generators would drift apart.
- A project made in studio can be registered in radar with its packages.
- radar's notifications link to the site's changelog and migration pages of that version.
- The site's tutorials open their blueprint in studio.
- radar's compatibility engine gives market its "compatible with Leyyo 3.x" badges and tells a
  plugin's author when a new major leaves the plugin's peer range.

## The object catalog (portal, user 2026-11-15)

Every enum, literal, decorator, class, error, config schema, i18n catalog, bundle and the like of
Leyyo is an object of portal, with its FQN.

- Kinds: package (versions, peers, area, FQN scope), class / interface / type (signature,
  extends / implements, JSDoc), enum and literal (values), decorator (targets, stereotype, order),
  error (base class, HTTP status, params, i18n text key), developer error key (with its `fix`),
  config schema (env variables, `@Settings` fields, defaults, JSON Schema), i18n catalog and
  bundle (keys, languages, bundles), provider and area, context key, hook channel, event topic,
  CLI kind.
- The objects form a graph: an error to its status and text, a decorator to its stereotype, a
  provider to its area, a class to the config it reads.
- Two sources, merged at build time into `dist/leyyo.catalog.json`, published with the package:
  the TypeScript compiler (types, signatures, JSDoc, values of enums and literals) and a dump of
  the Leyyo registry after loading the package (decorators, errors' status and params, `@Settings`
  defaults, i18n catalogs, provider areas). Portal reads the file on publish and never runs code.
  Community plugins of market publish the same file.
- Identity: an object is its FQN and its package; every version is a record of its own (`since`,
  deprecated, removed). A renamed object keeps a `movedTo` link from its old FQN.
- What it gives: permanent links (`docs.{domain}/v3/o/leyyo.core.RecordNotFoundError`); the API
  difference of two versions found by comparing their catalogs (added, removed, changed objects),
  so radar tells "the `X` you use is removed in 4.0" without a hand-written breaking change;
  studio's palette; a page per error with its status, params and fix.

### FQNs of objects that are not classes

`@Fqn` is a decorator, so it fits classes only; interfaces and types do not exist at runtime, and
a literal has only its `{Domain}Items` list. Decided 2026-11-15 (option D of four):

- By default the FQN is derived: the package's scope (`src/leyyo/namespace.ts`) and the export name
  (`leyyo.cqrs.CommandStatus`). The extractor computes it; the code does not change.
- Only when needed a JSDoc tag: `@fqn` keeps the old FQN of a renamed export, or `@movedFrom` on
  the new name.
- No two objects of one scope have the same name (an `interface Foo` and a `const Foo`); the
  extractor fails the build. A class / interface pair of the project's pattern is the one exception
  (below).
- Registering literals at runtime (`defineLiteral(FQN.of(...), ITEMS)`) is not part of it; added
  later only if it is useful on its own.
- Already with an FQN or able to get one where they are defined: classes, errors and `@Settings`
  (`@Fqn`), developer error keys (`leyyo.core.decorator.repeated`), decorators
  (`registry.define(...)`), i18n catalogs and bundles (dotted names, to be under the scope),
  context keys and hook channels (their `define` function).
- Accepted on 2026-11-15 too: the identity above (FQN and package, a record per version,
  `movedTo`).

### An interface and its class are one object (user, 2026-11-15)

A project names its class / interface pairs by a pattern, and the developer says which. Five
patterns are known; a project takes one or more of them (user, 2026-11-15):

| Pattern            | Class          | Interface        | FQN of the pair | Where it comes from                                         |
| ------------------ | -------------- | ---------------- | --------------- | ----------------------------------------------------------- |
| `i-prefix`         | `Order`        | `IOrder`         | `{scope}.Order` | C# and .NET, older Angular / TypeScript, Delphi             |
| `like-suffix`      | `Order`        | `OrderLike`      | `{scope}.Order` | TypeScript's `lib.d.ts` (`ArrayLike`, `PromiseLike`)        |
| `impl-suffix`      | `OrderImpl`    | `Order`          | `{scope}.Order` | Java, Kotlin, Spring; Leyyo's own                           |
| `interface-suffix` | `Order`        | `OrderInterface` | `{scope}.Order` | PHP: PSR (`LoggerInterface`), Symfony, Laravel              |
| `default-prefix`   | `DefaultOrder` | `Order`          | `{scope}.Order` | Spring (`DefaultConversionService`), Kotlin, Java libraries |

- A pair is found by its names under the pattern, not by counting implementations: the class and
  the interface are one object of the catalog, with one FQN, the domain name without the
  pattern's part (`I`, `Like`, `Impl`, `Interface`, `Default`). Other classes implementing the same
  interface (a provider's contract) stay objects of their own.
- A pair needs both names: `DefaultOrder` pairs only when an interface `Order` exists, so a lone
  `DefaultSettings` stays a class of its own; the same holds for every pattern.
- Not patterns, so not supported (user, 2026-11-15): classes named by their technology
  (`PostgresOrderRepository`, `InMemoryOrderRepository`; several implementations, no pair),
  `Abstract` base classes, capability interfaces (`Comparable`, `Disposable`, Go's `Reader`),
  data shapes (`OrderProps`, `OrderAttributes`, `OrderOptions`, DTOs), classes with a stereotype
  (`OrderEntity`, `OrderModel`), one name in two modules (Laravel's `Contracts`), and old
  prefixes of classes (`TOrder`, `COrder`).
- The patterns are given where the scope is defined, as a list:
  `defineNamespace('velo.sales', { pairs: ['impl-suffix', 'i-prefix'] })` in `src/leyyo/namespace.ts`.
- With several patterns, a name that pairs under two of them (an interface `Order` with both a
  class `OrderImpl` and a class `DefaultOrder`) makes no pair, with a warning; its objects keep
  their own FQNs.
- The class and the interface really share the FQN, also at runtime. Only `impl-suffix` and
  `default-prefix` change the class's name; in the other three the class already has the pair's
  name. `@Fqn(FQN)` takes `Impl` off the class name (`OrderImpl` -> `velo.sales.Order`).
  - A `default-prefix` class gives its FQN itself: `@Fqn(FQN.of('Order'))`, written by
    `leyyo generate`; the extractor warns when it is missing (user, 2026-11-15). Interfaces do not
    exist at runtime, so `@Fqn` cannot check that the pair's interface exists: `Impl` at the end
    is safe to take off, `Default` is not (a lone `DefaultSettings`).
- `impl-suffix` is Leyyo's own (the style rules) and the default; `leyyo new` asks which patterns
  (one or more) and writes them into `src/leyyo/namespace.ts`; a namespace in portal can keep a default for
  its new projects.
- The developer is led to keep to the chosen patterns (user, 2026-11-15), with warnings only,
  never an error (user, 2026-11-15):
  - a rule of Leyyo's ESLint config reads the patterns and warns (`warn`, never `error`) on a
    name off them (an `IOrder` or an `OrderLike` in an `impl-suffix` project);
  - the catalog's extractor warns too and never fails the build; a name off the patterns only
    makes no pair: its class and its interface stay two objects with their own FQNs;
  - `leyyo generate` and studio write the project's first pattern; `leyyo doctor` reports names
    off the patterns in an existing project, with the renames to make.
- The pair is the one exception to "no two objects of one scope have the same name".
- Changing the patterns later can change the FQNs of classes (taking `impl-suffix` away), so the
  catalog records `movedTo` for them; `leyyo doctor` can do the renames.

### Literals over enums, interfaces over classes (user, 2026-11-15)

The users of Leyyo are to be led to write literals instead of enums and interfaces instead of
classes in their code: those are types only, so `import type` erases them and they are never
really imported. No runtime coupling to the package's code, nothing in the bundle, no second
copy behind an `instanceof`, and a front end may use them; a change inside a class does not reach
a user who only knows its interface.

- The catalog and the documents show the interface first; the page of a merged object shows how to
  import its type (`import type { SlugTool }`) and its instance, never the class.
- Objects are marked `type-only` (interface, type, the type of a literal) or `runtime`.
- `leyyo generate` and studio write literals and interfaces only.
- `leyyo doctor` reports, in the user's project: TypeScript enums (suggesting the literal), value
  imports of names used only as types (suggesting `import type`), and imports of a class where the
  catalog has its interface.
- The ESLint config of `leyyo new` turns on `@typescript-eslint/consistent-type-imports` and forbids
  enum declarations.
- radar uses the marking: a change to a class that the project knows only by its interface is not
  a breaking change for it.

## Namespaces (portal, user 2026-11-15)

Like the `groupId` of Maven Central: not binding in code, binding in Leyyo's ecosystem.

- An account (a person or a team) owns namespaces; a namespace holds an FQN scope root
  (`velo`, covering `velo.*`), an npm scope (`@velo`) and optionally a GitHub / GitLab
  organization. A sub-scope (`velo.payments`) can be delegated to a team.
- Proof: a domain by a DNS TXT record (`leyyo-verify=...`); `io.github.<user>` given on its own to
  an account signed in with GitHub; an npm scope by the linked npm account's membership, or a
  package with a verification token under it.
- Reserved: `leyyo.*` and `@leyyo` for the official packages, and names such as `impala`, `core`,
  `test`, `example` and Leyyo's domain.
- Binding: the catalog accepts an object only under a scope its publisher owns (otherwise
  rejected or `unverified`), so no two packages take one FQN; market's `verified` badge needs the
  npm scope and the FQN scope; `leyyo new` asks portal and warns when the scope is not the
  user's, never blocks. At runtime nothing changes: `defineNamespace` never asks portal, Leyyo
  works offline and without it.
- Not needed to sign up, needed before the first publish; radar alone needs none.
- Rules still to write: transfer, disputes (trademarks), taking back unused namespaces, a domain
  whose TXT record is gone.

## radar

- Input: projects by their `package.json` name, scoped to the user or the team (names are not
  unique), with their `@leyyo/*` packages; or a pasted `package.json`, its `dependencies` or a
  `package-lock.json` (the installed versions and the transitive Leyyo packages). Everything but
  `@leyyo/*` is dropped at once, and the user is told so. A monorepo groups its children under
  one project. `leyyo doctor` / `leyyo update` can sync a project from CI with an access token.
- Notifications, each optional: new features (from the changelog; needs conventional commits or
  changesets at publish), version raises by semver part and against the declared range ("inside
  your range, `npm update` is enough" / "outside it"), vulnerabilities (affected and fixed
  versions, whether the project is affected), deprecated (npm's `deprecated` field) and migrated
  (a `leyyo.migratedTo` field) packages; also packages to raise together (from the peer ranges),
  `engines` and Angular peer changes, breaking changes with their migration guide or codemod, end
  of support dates, yanked versions.
- Delivery: email, webhook, Slack/Teams, RSS/Atom, optionally a GitHub issue or pull request;
  vulnerabilities at once, the rest as a daily or weekly digest; settings per account, project and
  package; snoozing.
- A health view per project and a README badge.
- Source: the publish events of the Leyyo packages (a hook on the registry, or npm's changes);
  advisories of Leyyo, optionally published to GitHub Advisory / OSV.

## market

- Plugins: npm packages built on Leyyo. The author gives the package name; the rest comes from npm
  (README, versions, downloads, license); its `dependencies` / `peerDependencies` on `@leyyo/*`
  prove it uses Leyyo. Packages with the `leyyo-plugin` keyword are found on their own and can be
  claimed.
- Showcase: apps in git repositories, read from the repository's `package.json`; ownership proven
  by signing in with GitHub / GitLab.
- A plugin manifest in `package.json`, in the provider pattern of Leyyo (e.g.
  `@someone/document-foo`); it sorts the plugin into its area, puts it into studio's palette
  (marked third party) and lets `leyyo add` wire it:
  ```json
  "leyyo": { "provides": "provider", "area": "document", "name": "foo" }
  ```
- Trust: badges `official` (`@leyyo/*`), `verified`, `unverified`; OSV scan, `deprecated`, install
  scripts marked; reports and takedown, with radar telling its users. Market never installs or runs
  the code.

## Paid packages (open, [56] and [58])

- A public package on npm with a license key checked at runtime (AG Grid Enterprise, MUI X Pro):
  no registry, no friction; the code can be read and the check bypassed, which these companies
  accept.
- Closed distribution: a token per customer in `.npmrc`; needs a registry. npm's private packages
  and GitHub Packages need every customer as a member; Verdaccio's auth is htpasswd. If chosen,
  the registry is a Leyyo service: npm's read protocol (packument and tarball), tokens from `id`
  and the licenses, tarballs on leyyo/bucket-mono, publish events to radar; "perpetual fallback":
  the versions released while the license was valid stay downloadable.
- Paid plugins of others: taking the payment makes market a distributor (invoices, taxes,
  refunds, a contract with the author). The lightest form: market takes the payment and issues
  the license key (a share to the author, e.g. Stripe Connect); the author distributes.
- The recommendation of 2026-11-15, not decided: start with the license key; build the registry
  when closed distribution or enterprise customers need it.

## Order (recommended, not decided)

1. `portal-mono`: the package catalog and the accounts ([52]), on impala-rd's OIDC and IAM.
2. radar ([53]): the smallest, useful at once.
3. market ([54]), before or with studio, which takes its palette from it.
4. studio ([55]), once `leyyo new` / `leyyo generate` are mature.
5. The site ([22], [23]) with Phase 6.
