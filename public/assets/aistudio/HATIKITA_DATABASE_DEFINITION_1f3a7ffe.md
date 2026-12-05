# HatiKita — Database Definition

Database: Neon PostgreSQL (`neondb`)  
Schema: `public`  
Purpose: Reference for Google AI Studio and application development.

## Existing table (preserved)

### `journal_entries`
Stores journal entries. This table existed before the feature migration; its existing record was preserved.

| Column | Type | Rules / meaning |
|---|---|---|
| `id` | INTEGER | Primary key, auto-increment |
| `entry_date` | DATE | Journal date |
| `journal_content` | TEXT | Journal content (existing app may encode title/mood metadata here; inspect current parsing before changing format) |
| `mood_score` | INTEGER | Existing mood score |
| `created_at` | TIMESTAMP | Defaults to current timestamp |
| `is_pinned` | BOOLEAN | New; NOT NULL, default `false`; pins a journal entry in the UI |

Indexes: primary key on `id`; `idx_journal_entries_entry_date` on `entry_date DESC`; partial index `idx_journal_entries_pinned_date` on `entry_date DESC` where `is_pinned = true`.

## New tables

### `journal_prompts`
Stores guided-journaling prompts.

| Column | Type | Rules / meaning |
|---|---|---|
| `id` | BIGINT | Primary key, identity |
| `slug` | TEXT | Unique stable identifier |
| `title` | TEXT | Prompt title |
| `prompt_text` | TEXT | Prompt question/instruction |
| `category` | TEXT | Defaults to `reflection` |
| `is_active` | BOOLEAN | Defaults to `true` |
| `created_at` | TIMESTAMPTZ | Defaults to now |

Eight starter prompts have been seeded. The app can fetch active prompts ordered by category/title. Do not insert duplicate slugs.

### `journal_entry_prompts`
Associates a journal entry with the guided prompt used to create it.

| Column | Type | Rules / meaning |
|---|---|---|
| `journal_entry_id` | INTEGER | Primary key; FK to `journal_entries.id`, ON DELETE CASCADE |
| `prompt_id` | BIGINT | FK to `journal_prompts.id`, ON DELETE RESTRICT |
| `created_at` | TIMESTAMPTZ | Defaults to now |

One prompt association per journal entry.

### `journal_entry_context`
Optional daily context related to a journal entry. This supports reflection and mood-pattern comparisons; it is not a diagnostic record.

| Column | Type | Rules / meaning |
|---|---|---|
| `journal_entry_id` | INTEGER | Primary key; FK to `journal_entries.id`, ON DELETE CASCADE |
| `sleep_quality` | SMALLINT | Optional 1–5 |
| `energy_level` | SMALLINT | Optional 1–5 |
| `stress_level` | SMALLINT | Optional 1–5 |
| `activities` | TEXT[] | Defaults to an empty array |
| `notes` | TEXT | Optional notes |
| `created_at` | TIMESTAMPTZ | Defaults to now |
| `updated_at` | TIMESTAMPTZ | Defaults to now; update when the row changes |

At most one context record per journal entry.

### `personal_milestones`
Stores important personal moments and achievements.

| Column | Type | Rules / meaning |
|---|---|---|
| `id` | BIGINT | Primary key, identity |
| `title` | TEXT | Required milestone title |
| `description` | TEXT | Optional details |
| `milestone_date` | DATE | Required date of milestone |
| `category` | TEXT | Defaults to `personal` |
| `journal_entry_id` | INTEGER | Optional FK to `journal_entries.id`, ON DELETE SET NULL |
| `created_at` | TIMESTAMPTZ | Defaults to now |

### `gratitude_items`
Stores one or more gratitude notes associated with a journal entry.

| Column | Type | Rules / meaning |
|---|---|---|
| `id` | BIGINT | Primary key, identity |
| `journal_entry_id` | INTEGER | Required FK to `journal_entries.id`, ON DELETE CASCADE |
| `item_text` | TEXT | Required gratitude text |
| `position` | SMALLINT | Defaults to 1; must be greater than 0 |
| `created_at` | TIMESTAMPTZ | Defaults to now |

Unique constraint: (`journal_entry_id`, `position`).

### `ai_insights`
Persists selected AI-generated reflections and summaries so users can revisit them.

| Column | Type | Rules / meaning |
|---|---|---|
| `id` | BIGINT | Primary key, identity |
| `journal_entry_id` | INTEGER | Optional FK to `journal_entries.id`, ON DELETE CASCADE |
| `insight_type` | TEXT | One of `mood_analysis`, `reflection`, `pattern_insight`, `weekly_summary`, `monthly_summary` |
| `period_start` | DATE | Optional start of summary period |
| `period_end` | DATE | Optional end of summary period; cannot be earlier than `period_start` when both exist |
| `content` | TEXT | Required generated insight text |
| `model_name` | TEXT | Optional model identifier |
| `created_at` | TIMESTAMPTZ | Defaults to now |

Do not treat AI output as a medical or mental-health diagnosis. Save only insights the user chooses to keep, where practical.

### `app_security_settings`
Singleton table for the app's optional PIN lock. Only row `id = 1` is allowed; that row is pre-created with `pin_enabled = false`.

| Column | Type | Rules / meaning |
|---|---|---|
| `id` | SMALLINT | Primary key; CHECK `id = 1` |
| `pin_enabled` | BOOLEAN | Defaults to `false` |
| `pin_hash` | TEXT | Hash only; never store the raw PIN |
| `pin_salt` | TEXT | Per-PIN random salt |
| `pin_algorithm` | TEXT | Defaults to `pbkdf2-sha256`; application must use matching secure parameters |
| `updated_at` | TIMESTAMPTZ | Defaults to now |

Constraint: when `pin_enabled = true`, both `pin_hash` and `pin_salt` must be non-null. Perform PIN hashing and verification in the trusted server/application layer, never in client-side code. Add retry throttling/temporary lockout and never log or return the PIN/hash to the UI. The database flag alone does not implement authentication or app locking.

## Relationships

- `journal_entries` 1—0..1 `journal_entry_context`
- `journal_entries` 1—0..1 `journal_entry_prompts` — `journal_prompts` 1—many `journal_entry_prompts`
- `journal_entries` 1—many `gratitude_items`
- `journal_entries` 1—many `ai_insights` (or an insight can be period-wide with `journal_entry_id = NULL`)
- `journal_entries` 1—many `personal_milestones` are optionally linked; a milestone may exist without a journal entry
- `app_security_settings` is a singleton app-level settings row and is not linked to journal entries

## Feature-to-data mapping

| Feature | Data source |
|---|---|
| On This Day | Query `journal_entries` by month/day of `entry_date`; show entries from earlier years |
| Mood Pattern Insights | Aggregate `journal_entries.mood_score`; optionally compare with `journal_entry_context`; store saved summaries in `ai_insights` |
| Life Context Tracker | `journal_entry_context` |
| Guided Journaling | `journal_prompts`; link selected prompt via `journal_entry_prompts` |
| Memory Timeline | Combine `journal_entries` and `personal_milestones`, ordered by date |
| AI Reflection | Existing AI reflection endpoint; optionally persist chosen result in `ai_insights` |
| Personal Milestones | `personal_milestones` |
| Voice Journaling | Reuse existing transcription flow and save transcript into the journal entry; no new table is needed unless audio files themselves will be retained |
| Gratitude Journal | `gratitude_items` |
| Journal Export | Read existing and related tables and export selected data; no export-history table is needed for the current scope |
| Pin a journal entry | `journal_entries.is_pinned` |
| App PIN lock | `app_security_settings` |

## Implementation notes

- Preserve the existing `journal_entries` structure, ID type, content format, API behavior, and stored row. Do not recreate or truncate this table.
- Use parameterized SQL and the existing server-side database connection. Do not expose `DATABASE_URL` or database credentials to browser code.
- Keep date filtering timezone-safe and consistent with the app's existing date handling.
- Use transactions when saving a journal entry together with its context, selected prompt, or gratitude items.
- The database migration is already applied to the Neon `production` branch. New empty feature tables are expected until users begin using those features.
