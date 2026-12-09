# Entropic Analytics API reference (v0)

Field and route names as shown on the Swagger page, `https://entropicanalytics.com/v0/docs/`,
pasted by Chris on 2026-12-09. This is names only: the page was pasted with types and
route parameters collapsed, so field types and query filters are not recorded here. For
filters, paging and practical caveats see the October 2026 document
`Entropic Analytics API Hierarchy.md` (Chris's desktop, `WORK ACTIVE`), which was written
against the old `/api/` prefix. The full machine-readable schema is at `/v0/schema/` and
needs a token.

- Base URL: `https://entropicanalytics.com/v0/`
- Auth: header `Authorization: Token <key>`
- All routes are GET. A `*` marks a field the schema lists as required.

## Routes

Every list route below also answers at `/{id}/` for one record, except the two
supply-demand routes. 28 routes in all.

| Family | List routes |
| --- | --- |
| Flows | `/flows/`, `/flows-by-cycle/`, `/flows-by-gas-day/`, `/flows-by-location/` |
| Pipelines | `/pipelines/`, `/pipelines/cycles/`, `/pipelines/directions/`, `/pipelines/location-aliases/`, `/pipelines/location-directions/`, `/pipelines/location-types/`, `/pipelines/locations/`, `/pipelines/locations-ldd/`, `/pipelines/notices/` |
| Supply-demand | `/supply-demand/national/current/`, `/supply-demand/national/history/` |

## Paging

Every paginated list has `next`, `previous`, `estimated_count`, `estimated_pages`,
`results`.

## Flow rows

Fields common to all four flow schemas:

`id*`, `gas_day*`, `source_file*`, `transformed_files*`, `design_capacity`,
`operating_capacity`, `total_scheduled_quantity`, `operationally_available_capacity`,
`interruptible`, `all_quantity_available`, `posted_at`, `created_at*`, `updated_at*`,
`original_unit` (nullable), `extract_file`, `pipeline*`, `cycle*`, `subdataset*`, `job`,
`step`

| Schema | Route | Additional fields |
| --- | --- | --- |
| `Flow` | `/flows/` | `location_direction`, `ngi_cycle*`, `ngi_direction*`, `ngi_location_lookup_mode*`, `location_name*`, `location_proprietary_id*`, `flow_indicator*`, `pipeline_calls_location` |
| `FlowByCycle` | `/flows-by-cycle/` | `location_direction*`, `derived_fields` |
| `FlowByGasDay` | `/flows-by-gas-day/` | `location_direction*`, `derived_fields`, `no_notice_quantity`, `scheduled_with_no_notice`, `no_notice`, `no_notice_job` |
| `FlowByLocation` | `/flows-by-location/` | `location*`, `direction` (nullable), `derived_fields`, `no_notice_quantity`, `scheduled_with_no_notice`, `no_notice_job` |

`original_unit` values: `MMBtu`, `Dth`, `Mdth`, `GJ`, `TJ`, `e3m3`, `MCF`, `MMCF`, `BCF`.

`direction` values: `receipt`, `delivery`, `injection`, `withdrawal`, `flow-forward`,
`flow-reverse`, `inventory`, `change-inventory`, `net-storage-change`.

## Lookup rows

| Schema | Fields |
| --- | --- |
| `Pipeline` | `id*`, `cycles*`, `subdatasets*`, `code*`, `name*`, `ferc_code`, `url*`, `pipeline_group*`, `owner`, `short_name`, `cycle_required`, `interstate_ind`, `created_at*`, `updated_at*` |
| `Cycle` | `id*`, `name*`, `is_standard` |
| `Direction` | `id*`, `name*`, `sign` (+1 or -1), `created_at*`, `updated_at*` |
| `LocationType` | `id*`, `name*`, `created_at*`, `updated_at*` |
| `Location` | `id*`, `county*`, `state*`, `country*`, `locations_ldd_id*`, `name*`, `latitude`, `longitude`, `best_sample`, `posted_at`, `created_at*`, `updated_at*`, `pipeline*`, `connecting_location`, `location_type`, `functional_location_type`, `connecting_party`, `naics`, `segment`, `tariff_zone`, `power_plant` |
| `LocationDirection` | `id*`, `pipeline*`, `proprietary_id`, `data_reference_number`, `ignore_lookup`, `created_at*`, `updated_at*`, `location*`, `direction*` |
| `LocationAlias` | `id*`, `pipeline_calls_location*`, `pipeline_calls_location_normalized*`, `is_active`, `ignore_lookup`, `created_at*`, `updated_at*`, `location_data`, `subdataset*`, `location*` |
| `LocationsLdd` | `location_data_id*`, `location_id*`, `pipeline_id*`, `pipeline_name*`, `county*`, `state*`, `country*`, `ngi_direction*`, `flow_indicator*`, `up_down_indicator*`, `up_down_id*`, `up_down_name*`, `up_down_location_name*`, `up_down_proprietary_id*`, `up_down_company_identifier*`, `location_name*`, `company_identifier*`, `location_proprietary_id*`, `location_data_reference_number*`, `location_type*`, `receipts_location_zone*`, `deliveries_location_zone*`, `segment_number*`, `location_status*`, `posted_at*`, `created_at*`, `updated_at*` |

## Notices

`NoticeRead`: `id*`, `pipeline*`, `subdataset*`, `notice_type*`, `notice_type_2`,
`posted_at`, `effective_at`, `ends_at`, `responded_at`, `notice_id*`, `prior_notice_id`,
`subject*`, `body`, `notice_status_description`, `required_response`, `critical`,
`created_at*`, `updated_at*`

## Supply-demand

`ModelOutputCurrent` and `ModelOutputHistorical`: `id*`, `target_date*`, `value*`,
`basis*` (`forecast`, `estimate`, `calibrated`), `horizon_days*`, `truing_adjustment`,
`nomination_sample`, `effective_at` (required on current only), `entity*`, `metric*`,
`batch_run*`

## Checked against the live API, 2026-12-09

The full schema is saved as `ENTROPIC_API.json` (types and query filters are in there).

- **Quantities are Dth.** `total_scheduled_quantity` and the capacity fields are integers
  already converted to Dth (MMBtu); `original_unit` records what the operator posted.
  Clear for Mdth, e3m3, MMCF and TJ rows; inferred for MCF and GJ. Details in
  `ENTROPIC_INTEGRATION_PLAN.md`.
- **`derived_fields` was `{}` on every row** of a full gas day.
- **An invalid token gets 403**, not 401, on data routes: `{"detail": "Invalid token."}`.
  A key without access to a route also gets 403, with a permission message.
- **Flow filters** on the by-cycle and by-gas-day routes: `gas_day`, `start_gas_day`,
  `end_gas_day`, `pipeline`, `cycle`, `location_direction`, `subdataset`, `limit`, `cursor`.
- **`/flows-by-gas-day/` can hold two rows for one meter and day**, differing by
  `subdataset`.
- **Speed:** one gas day of `/flows-by-gas-day/` (20,318 rows, `limit=5000`) took about
  8 seconds; one meter's 31 days of `/flows-by-cycle/` took 0.3 to 3 seconds.
- `/supply-demand/national/current/` returned 200 with a shape that does not match the
  schema.
