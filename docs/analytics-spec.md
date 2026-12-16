# Managers' analytics dashboard – specification

Visible to **managers only** (same rule as ratings and feedback). Every figure is
computed for a **custom date range** chosen freely by the manager (from / to),
with quick presets (this week, this month, last 30 days, this year).

## Metrics

| Metric | Definition | Source columns |
|---|---|---|
| Handling time | From the moment a ticket was **taken into handling** until it was closed | `closed_at − taken_at` |
| Total time | From the moment the ticket was **opened** until it was closed | `closed_at − created_at` |
| Averages of both | Mean (and median, which is robust to outliers) per range | resolved tickets only |
| Most common request type | Count of tickets per category, ranked | `category` |
| Most tickets handled | Closed tickets per handler, ranked | `closed_handler_id` |
| Best averages | Lowest mean handling time per handler (minimum sample, e.g. ≥ 5 tickets, to avoid noise) | `closed_handler_id`, handling time |
| Per team | Every figure can be filtered by the team that **closed** the ticket | `closed_team` |
| Ratings | Average rating and count per range / team / handler | `ticket_feedback` |

## Definitions
- **Taken into handling** (`taken_at`): the first time a ticket leaves status *new*
  or gets a handler. Set once by a database trigger and never reset, so a reopened
  ticket keeps its original start.
- **Closed** (`closed_at`): set when the status becomes *resolved* or *cancelled*;
  cleared on reopen. The closing team and handler are frozen at that moment, so
  later transfers don't rewrite history.
- Time averages use **resolved** tickets; cancelled tickets are counted separately.
- Range filter: tickets **closed** within the range (for times, handlers, teams),
  tickets **opened** within the range (for volume and request types).

## Data retention
Ticket rows are kept forever (~2 MB/year at current volume), so statistics are
never lost. Attachments are deleted 180 days after closure; this doesn't affect
any metric.
