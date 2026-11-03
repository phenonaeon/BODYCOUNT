# BODYCOUNT — Corrections Log

*Public, append-only record of every change to a published figure, source or claim. Parsed by `src/data/corrections.ts`; validated by `npm run ui:journalism`. Like the taxonomy (D-008), this document is the canonical source: there is no parallel JSON.*

*Format. One row per correction, oldest first, newest at the bottom. Never edit or delete a published row; a correction to a correction is a new row.*

- `date`: ISO date the correction was published (`YYYY-MM-DD`). Not in the future; rows in date order.
- `event_id`: the taxonomy `id` the correction applies to, or `—` for a site-wide correction (`field` = `site`).
- `field`: a taxonomy column (`name`, `category`, `location_kind`, `gps`, `extent`, `start`, `end`, `low`, `mid`, `high`, `palette_id`, `accomplices`, `sources`, `notes`, `id`), or `row` (a whole event added or withdrawn; `event_id` may then be an id no longer in the taxonomy), or `site` (methodology, interface wording).
- `before` / `after`: the value as published and as corrected. `—` means empty. They must differ.
- `reason`: why, in plain language. Required.
- `sources`: comma-separated source handles supporting the correction, as in the taxonomy. Required except for `site` rows, which may use `—`.

| date | event_id | field | before | after | reason | sources |
|---|---|---|---|---|---|---|
