# Reoon Email Verifier API — endpoint map

Reference for maintainers of this node. Base URL is fixed at
`https://emailverifier.reoon.com/api/v1` and is never configurable, so a valid
API key can never be sent to an arbitrary host.

Source: <https://www.reoon.com/articles/api-documentation-of-reoon-email-verifier/>

## 1. Single email verification

**`GET /verify`**

Query parameters: `email`, `key`, `mode` (`quick` or `power`; the API defaults to
`quick` when omitted, this node defaults to `power`).

### Quick mode

Low-latency entry check: syntax, disposable detection, MX/domain acceptance,
invalid or expired domain signals, role-account detection. It does **not** deeply
verify the individual mailbox.

Statuses: `valid`, `invalid`, `disposable`, `spamtrap`.

Fields: `email`, `status`, `username`, `domain`, `is_valid_syntax`,
`is_disposable`, `is_role_account`, `mx_accepts_mail`, `is_spamtrap`,
`is_free_email`, `mx_records`, `verification_mode`.

### Power mode

Deep verification: adds mailbox/inbox state, SMTP connectivity, deliverability,
catch-all, disabled and inbox-full signals. May take seconds to over a minute.

Statuses: `safe`, `invalid`, `disabled`, `disposable`, `inbox_full`, `catch_all`,
`role_account`, `spamtrap`, `unknown`.

Fields: everything from Quick, plus `overall_score`, `is_safe_to_send`,
`can_connect_smtp`, `has_inbox_full`, `is_catch_all`, `is_deliverable`,
`is_disabled`.

Reoon states this endpoint should not be used as a bulk mechanism, and should not
be called continuously with more than five threads.

## 2. Bulk task creation

**`POST /create-bulk-verification-task/`**

JSON body:

- `name` — optional, maximum 25 characters
- `emails` — required array of strings, up to 50,000 entries
- `key` — **required, in the body**

> The key location is the single most error-prone part of this API. A previously
> tested community node sent the key in the query string here; Reoon answered
> `HTTP 400 — API key not provided.` See `test/contract-bulk-create.test.js`,
> suite "a key vai no BODY (regressao critica)".

Bulk verification runs at Power-mode depth. Reoon removes duplicates during task
creation. Multiple tasks are processed one at a time.

Success: HTTP 201 with `status`, `task_id`, `count_submitted`,
`count_duplicates_removed`, `count_rejected_emails`, `count_processing`.

## 3. Bulk task result and progress

**`GET /get-result-bulk-verification-task/`**

Query parameters: `key`, `task_id`.

> The formal endpoint definition uses `task_id`. A Python example on the same
> documentation page shows `task-id`. This node follows the formal definition.

Statuses: `waiting`, `running`, `completed`, `file_not_found`,
`file_loading_error`, or another status.

Fields: `task_id`, `name`, `status`, `count_total`, `count_checked`,
`progress_percentage`, and `results` once completed.

> `results` is described in prose as an array of objects, while the worked
> example shows an object keyed by email address. Both shapes are supported —
> see `nodes/ReoonEmailVerifier/shared/results.ts`.

## 4. Account balance

**`GET /check-account-balance/`**

Query parameter: `key`.

Response: `api_status`, `remaining_daily_credits`, `remaining_instant_credits`,
`status`. Does not consume verification credits.

## Status interpretation supplied by Reoon

Safe and Role are valid/safe categories. Catch-All is a domain accepting
arbitrary addresses. Invalid is unavailable or unregistered. Inbox Full is
temporarily unable to receive. Spamtrap is dangerous. Disabled was previously
valid but is now disabled. Disposable is temporary. Unknown could not be
conclusively verified; Reoon states Unknown results are refunded.

This node does not translate these statuses into any business rule. That
classification belongs in the workflow that consumes the node.
