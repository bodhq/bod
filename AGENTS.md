# Project working rules

## Code language

- Use English for identifiers, filenames, and other code names.
- Write explanatory code comments in Czech, lowercase and without diacritics.
- Preserve the spelling of referenced identifiers, API names, URLs, and tool
  directives inside comments; do not break lint suppressions or other tooling.
- User-facing strings belong to localization and retain normal spelling,
  capitalization, and diacritics. Documentation is not a code comment.
- Avoid decorative typographic separators such as middle dots and ornamental
  symbols in product and CLI copy. Use plain headings, punctuation, and explicit
  status labels.

## Frontend architecture

- Read `docs/content/development/architecture.md` and `docs/content/development/design-system.md` before changing shared UI.
- Keep routes thin. Put screen composition in the owning area's `views`
  directory, data and derived state in hooks/API adapters, and reusable UI
  in `core/ui`.
- Keep module source roots limited to `entry.tsx`, `module.ts`, `public.ts`,
  `styles.css` and directories. Put the module view and loading view in
  `workspace/views`. Other agendas may consume only the public entry.
- In the host, core and modules, group code by area. Use `views/` for screens,
  `components/` for their parts, `hooks/useName.ts` for screen state, `api.ts`
  for adapters and `queries.ts` for shared query definitions. Create only
  directories with content. Use PascalCase for components and kebab-case for
  other filenames except hooks and established entry points.
- Keep each area's paired `cs` and `en` dictionaries under the owning package's
  `i18n/`. Use `MessageShape<typeof cs>` for English and compose dictionaries
  in `i18n/index.ts` with `mergeMessages`. Register the module namespace there
  and import `./i18n` from `module.ts`.
- Reserve `modules` for extensible school agendas. Authentication, account,
  access management, and generic record infrastructure belong to `core`.
  Composition, module registration, and the cross-agenda overview belong to
  `application`. Neither core nor modules may import application.
- Keep school-specific group workflows and school-year scope in `modules/school`;
  do not introduce a catch-all shared module.
- Treat `packages/core-web/src/ui` as the only source for shared controls, surfaces,
  navigation, overlays, feedback, and layout primitives. Reuse those components;
  do not recreate their appearance in module CSS or one-off JSX classes.
- Keep backend/API contracts out of UI primitives. Keep module-specific visual
  diagrams in their owning module.

## Visual system

- `docs/content/development/design-system.md` is the canonical design specification and
  `packages/core-web/src/ui/styles/tokens.css` is the source of visual tokens. Do not add a
  parallel palette, spacing scale, radius scale, or control style.
- Use `Page`, `ModuleLayout`, `Section`, `Panel`, and `PanelHeader` for page
  hierarchy. Use `Button`, `Input`, `Select`, `Textarea`, `Checkbox`, `Switch`,
  `ChoiceGroup`, `Badge`, `Dialog`, and shared feedback components for controls.
- Select buttons by intent across every module. `Button` changes data,
  `ButtonLink` is the single 3D call to action for starting a task,
  `NavigationLink` is the flat route for a return, detail, related screen, or
  optional route, and `NavigationButton` is a flat local action or view change.
  Keep optional account links flat. Give only data-changing actions a status
  tone; never restyle shared button types within a module.
- Put page actions in the panel/card that describes the content they change.
  Do not leave action buttons beside unrelated text or floating between cards.
  Navigation tabs belong in navigation; drawing controls belong in a clearly
  surfaced canvas toolbar; empty-state actions stay inside the empty state.
- Keep frequent navigation and context views directly visible when space
  allows. Use explicit controls or a context sidebar; reserve overflow menus
  for less frequent record management, not primary navigation.
- Use a card when it groups a task, record, or related controls. Avoid nested
  cards and avoid turning every paragraph or statistic into its own card.
- Continuous workspaces such as chat or editors use `ModuleLayout` and
  `MasterDetail` with `variant="workspace"`, without an outer card or page
  gutters. Use shared `WorkspaceHeader` and `WorkspaceDocument`; preserve
  cards for bounded tasks and records. Adapt split panes to the available
  content width, not only the viewport width.
- Prefer shared `ui-*` primitives and semantic layout components over repeated
  utility-class bundles. Module CSS may arrange module content and draw its
  domain visualization; it must not restyle common controls.
- Use the primary accent for the main action and current selection, not as
  decoration on every element. Status colors communicate status. Keep switch
  outlines stable and do not add decorative dotted backgrounds or gradients to
  application pages.
- Never use a decorative left stripe to mark selected, current, or status rows
  and cards. Use shared selected backgrounds, full outlines, or badges.
- Use `Badge` and `BadgeGroup` only for supplementary metadata attached to
  identifiable content. A badge must never be the main information itself.
  Table cells, labeled detail values, metrics, and comparison values use text
  (`ValueText`, `ValueGroup`, `DateText` when useful), including status columns.
  The field's meaning, not its data type, determines whether a badge is appropriate.
  Keep headings, names, descriptions, and primary values as text.
- Avoid native dropdowns when a compact, clearer choice pattern exists. Use a
  dropdown only for a genuinely long or familiar option list.
- Keep one clear visible cancel/close action in dialogs; Escape may close when
  safe, and clicking outside must not discard edits.
- Choose presentation by task: independent creation and multi-step work use
  the main workspace, small edits stay inline, related information uses a
  context panel, and dialogs serve short supporting operations or explicit
  confirmations. Menus choose actions, not full workflows. Reuse the same
  form and workflow for the same operation across all entry points.

- Every `Badge` starts with its centrally assigned semantic icon. Use `kind`
  for known metadata types and `kind="status"` for statuses; do not supply
  per-screen icons. Display usernames as plain identity text, never badges.

## Responsive behavior

- Design narrow screens from 320 CSS px upward. Prevent page-level horizontal
  overflow; wide timetables and floor plans may scroll inside their own labeled
  canvas.
- Keep touch targets at least 44 px, preserve readable text and safe-area
  insets, and keep the module tabs in the top navigation rather than the
  application sidebar.
- On phones, let module tabs scroll horizontally, keep global menu/theme
  controls reachable, and let dialogs fit short viewports without hiding
  actions or the close control.
- Check light/dark themes, keyboard focus, long Czech labels, 200% text zoom,
  and both narrow and desktop layouts for shared UI changes.

## Change discipline

- Preserve unrelated working-tree changes. Never reset or clean user work.
- Do not change backend-owned files for a frontend task unless explicitly asked.
- Do not add or run tests unless requested. Type checks, lint, builds, and
  read-only inspection are fine when they help verify a change.
- Update the relevant shared primitive first, then migrate its consumers; do
  not fix the same inconsistency separately in each screen.
- Report what was changed and what was actually verified. Do not claim a visual
  review unless a browser or screenshots were inspected.

## Contributing & Commit Conventions (Mandatory)

These requirements apply to every AI agent and development tool:

1. Before starting any work, read and follow `CONTRIBUTING.md`.
2. Never create a commit outside its Conventional Commits rules. Use English,
   the permitted types, an optional lowercase scope, an imperative description,
   and a header of at most 72 characters. No `wip`, `tmp`, generic messages,
   or unrelated changes in one commit. PR titles follow the same rules.
3. Before every commit, inspect `git diff --staged`, run lint and typecheck,
   and run the relevant project tests. Choose checks appropriate to the staged
   change as described in `CONTRIBUTING.md`; report what actually ran and any
   failures. This does not authorize unrelated tests or changes.
4. When fixing a GitHub issue, add `Fixes #<issue>` to the commit body or PR
   description, using the actual issue number.
5. Keep the existing working tree intact and stage only the intended change.
   Do not bypass commit checks or rewrite published history to satisfy them.
