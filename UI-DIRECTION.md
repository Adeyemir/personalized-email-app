# Component refresh

The owner requested stronger components while keeping the zinc palette. This supersedes the earlier minimal-UI shortcut; the app remains a small, single-owner tool.

Primary reference: [shadcn sidebar blocks](https://ui.shadcn.com/blocks/sidebar), adapted into a fixed, compact workspace navigation with an active item and a quiet header. Keep the existing white/zinc roles, derived app-name identity, small icon strokes, and clear action hierarchy.

Secondary references: [data-table patterns](https://ui.shadcn.com/docs/components/data-table) for bounded table toolbars, row actions, and pagination; [empty states](https://ui.shadcn.com/docs/components/empty) for an icon, clear explanation, and a relevant next action. No data-grid library or extra product controls are required.

| Decision                                                            | Source / reason                                                     |
| ------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Zinc canvas, white surfaces, dark primary buttons                   | Owner's approved palette                                            |
| Sidebar, active navigation, mobile navigation dialog                | Sidebar reference; the five existing destinations                   |
| Shared button, status, modal, empty-state and pagination components | Component references; consistent controls across screens            |
| Contacts table first; add/import in focused dialogs                 | Existing task sequence, table pattern and mandatory preview/consent |
| Formatting tools and viewport preview                               | Existing compose requirements; controls perform real edits          |
| Outline icons, subtle borders and restrained shadows                | Existing palette and component reference detail                     |

No tracking, business logic, auth exceptions, sending rules, or suppression behavior change. No decorative photography, fake charts, inactive controls, or additional marketing features are introduced. Visual browser verification depends on an available connected browser; behavior, types and build are checked separately.

## Result

### Sharper components, same palette

The owner requested a more professional app mark and sharper components. Keep the existing zinc/white palette, sidebar/content layout, and shared component references. Use a neutral mail symbol instead of the single-letter badge; the visible name remains environment-driven and no company logo is invented. Component radii are role-based: 6px controls, 9px surfaces, 12px dialogs, and 5px small controls/badges. Strengthen labels within the existing zinc scale, increase small table/button text slightly, use a clear inset navigation indicator, and retain native focus/loading/disabled behavior. No business logic, email styling, database, or environment changes are part of this refinement. The existing UI and the owner's screenshots remain the reference lock; additional Refero research is skipped per their instruction.

| Decision | Source | Purpose |
| --- | --- | --- |
| Neutral mail mark and configured wordmark | Owner's feedback on the I badge; existing outline icon vocabulary | Recognizable email-tool identity without fixed company branding |
| Shared radius tokens | Owner's request for sharper components; existing local component system | Consistent control, card, badge, and dialog edges |
| Stronger labels and modestly larger small text | Owner's screenshots; existing zinc text roles | Readable totals, fields, tables, and navigation |
| Clear active navigation and restrained shadows | Existing sidebar/data-table reference lock | Make current location and actions easy to identify |

The formatting refinement replaces the code-based textarea toolbar with a narrow Tiptap visual editor using the existing typography, borders, icon controls, modal and action roles. Bold/italic render directly in the editor and expose pressed states. Links use a focused dialog, and Undo/Redo and keyboard shortcuts are available. The owner explicitly requested removal of confusing star codes; no extra design research, layout redesign, raw-HTML mode, or drag-and-drop builder is introduced.

Image and brand controls extend the same Compose surface: an image icon opens the shared library dialog, uploaded body images appear as removable cards beneath the text, and a collapsed Layout & branding panel contains native layout/colour/heading/button controls and saved layouts. The existing modal, notices, pagination, focus rules, zinc palette, and button hierarchy are retained. Email designs use the existing bounded table renderer with an optional logo/accent/header/button and compact mandatory footer; no raw HTML or drag-and-drop editor is introduced. Uploaded assets provide the imagery rather than invented brand graphics. Additional Refero research remains skipped at the owner's request.

Recipient selection follows the existing contacts table and dialog pattern: a native radio choice in Compose, a searchable paginated checkbox list in the shared Modal, and the existing dark confirmation action. Native labels, keyboard focus, selected-count announcements, and page-scoped selection controls keep the interaction explicit. The white/zinc palette, spacing, avatars, pagination, and button roles remain the locked visual target; the owner asked to skip additional Refero research. Recipient choices are saved with the draft and checked again by the server at confirmation and dispatch.

Implemented the sidebar/header and mobile navigation dialog, shared button/status/modal/notice/empty-state/pagination components, dashboard metric strip and allowance card, compact row actions, focused contact/import dialogs, compose formatting toolbar and desktop/mobile preview controls, delivery-detail progress panels, and refreshed login. The palette remains zinc/white with semantic red reserved for existing error/destructive states.

CSV preview also shows ignored source columns and duplicate-header warnings. No additional UI-library framework was introduced; icons use Lucide and components remain local Tailwind/CSS.

Verification: TypeScript, lint, 114 unit/integration tests and the production build pass. Authenticated HTTP checks verify the refreshed shell and all main pages, plus the forgiving CSV preview responses. No browser is connected in this workspace, so no rendered desktop/mobile screenshot review is claimed.

Recipient-selection verification: TypeScript, lint, the production build, and 125 unit/integration tests pass. Authenticated HTTP checks verify the new Compose controls, eligible-contact endpoint, saved recipient scope, reopening a selected-recipient draft, and exact confirmation count. The temporary verification draft was removed. Browser discovery remains empty, so no browser screenshot review is claimed.

Image/layout verification: TypeScript, lint, the production build, and 134 unit/integration tests pass. Live HTTP checks verify the Compose image/branding controls, private uploads and reads, reusable layout save, campaign design persistence, and embedded image payloads. Temporary verification data was removed and no emails were sent. The existing browser connection remains unavailable; no desktop/mobile or inbox visual review of the new image layout is claimed.

Visual-formatting verification: TypeScript, lint, the production build, and all 144 tests pass. The actual editor model applies/removes marks without inserting formatting characters. Live HTTP checks verify the visual editor controls, structured draft save/reload, and matching rendered email formatting. A temporary draft was removed after verification; no emails were sent. Browser visual/interaction review remains unavailable.

Sharper-component verification: TypeScript, lint, production build, and the existing 144 tests pass. Read-only live HTTP checks verify the shared mail mark on login/all main pages, delivered radius tokens, and unchanged authentication rejection. The preview has been restarted with the refined components. Browser discovery still reports no available browser, so no screenshot/visual review is claimed.
