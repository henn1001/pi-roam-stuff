# Tasks

## 1. Scheduler cadence and eligibility

- [x] 1.1 Replace deadline and fallback wakeups with one wall-clock minute tick. Verify with a controlled clock that a slot due at 00:01:05 waits until 00:02:00, retains its due time, and remains Scheduled. Verify no timer when there is no eligible work and immediate manual runs.
- [x] 1.2 Apply grace from the original due time at each tick. Remove Off, reject zero, and retain the 12-hour default. Verify one-minute grace at 00:02:00 and expiry at 00:03:00 for a slot due at 00:01:05, the inclusive boundary, and selection of only the newest missed slot. Update the editor and README examples.
- [x] 1.3 Move routine idle checks to the minute tick and extend the worker lease to 120 seconds. Verify that short tracked activity between checks postpones firing and that settlement still requires new input to re-arm.
- [x] 1.4 Retain startup cleanup and wait an hour between cleanup passes. Verify that expired diagnostics are hidden between passes; cached summaries may wait for cleanup. Document the idle and cleanup cadences in the README.
