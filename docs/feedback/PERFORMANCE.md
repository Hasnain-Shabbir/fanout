# Battery and performance (2026-12-30)

macOS listed Fanout under "Using Significant Energy". To be worked on further.

## Measured on the installed app (running for about a day)

- The window process was the biggest cost: 6% CPU in one sample, 23% in another, about 1,000 wake-ups a second.
- The whole app, including what runs inside it, was about 21% over one minute. About half was `claude` sessions, which macOS counts as Fanout.

## Measured in a test copy (fake claude, window visible)

| Case | Window + GPU CPU |
|---|---|
| Idle | about 0.1% |
| One sidebar "working" spinner | about 1.4% |
| Same spinner in 8 steps | about 0.6% |
| Heavy streaming output, Markdown styling off | about 4% |
| Heavy streaming output, Markdown styling on | about 4.5% |

## Found: colour overlays pile up

With Markdown styling on, the overlays were never removed until their line left the scrollback (10,000 lines by default).
They grew by about 120 a second: 15,728 after two minutes of output.

Fix written, not merged: colour only the lines around the screen and redo it on scroll. Overlays stay near 215.
It passes the type check, 597 unit tests and the Markdown end-to-end test (the other end-to-end tests were not run).
The patch is [patches/markdown-overlays.patch](patches/markdown-overlays.patch), made from `staging`: `git apply` it.

The test did not reproduce the 23%, so this fix alone is not proven to solve the battery use.

## Workaround

Turn off Markdown styling in Settings (clears the overlays at once), and close sessions you are done with.

## Still to check

- Measure the real app again with styling off.
- Cost of screen drawing with several busy terminals, a large window and long real sessions.
- Cost of the background `git` and dev-server checks (short-lived processes; not measured).
- Memory growth over a day.
- Stepped spinner: cheaper, but changes the look (decision).
