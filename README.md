# 🕵️ Guess the Subreddit

**A daily ritual for a community that loves Reddit's weird corners — built for [Reddit's Game of the Day Hackathon 2026](https://redditgameofday2026.devpost.com/).**

Every day at midnight UTC, the same five fictional posts go out to every player — one shared puzzle, one shared conversation. Guess where each post belongs, compare your score on the daily leaderboard, and come back tomorrow to keep your streak alive.

## How to play

1. Open the daily post — a fresh game is published automatically every day at midnight UTC.
2. Read each post (title + excerpt) and pick the subreddit it belongs to from four options.
3. Answer fast: every correct answer is worth **100 points + a speed bonus of up to +50** (the bonus drains 5 points per second).
4. Get all five right and earn a **+100 perfect bonus** — a max of **850 points per day**.
5. Share your result: copy your Wordle-style 🟩🟥 grid, or post it as a comment on the daily thread.

## Features

- **A new puzzle every day** — the daily set (2 easy + 2 medium + 1 hard) is picked by a date seed, so every player gets the same five questions each day, Wordle-style.
- **Streaks & flair** — play consecutive days to build a streak. Hit 3, 7, or 30 days and the app awards you a subreddit flair: 🔥 3-Day Sleuth, 🕵️ Week Sleuth, 🏆 Subreddit Sage.
- **Leaderboards** — daily leaderboard (score, ties broken by finish time) and an all-time longest-streak board, with Snoovatar avatars.
- **Player stats** — games played, accuracy, average score, best streak, and perfect days.
- **Yesterday's answers** — missed a day? See yesterday's questions, the correct subreddits, and a short note on why each post fits its community.
- **Resume mid-game** — close the post halfway through and pick up where you left off.
- **No login required to play** — anyone can play the full game; logging in saves your streak, stats, and leaderboard rank.
- **250 hand-written questions** across 105 subreddits, rotating on a 50-day no-repeat cycle — every question appears exactly once per cycle. Every post is fictional, written in each community's authentic voice — no real posts, no real usernames, no external data.
- **Juicy feedback** — correct answers burst with a rising upvote arrow, wrong answers shake red, and a perfect game rains confetti.

> **A note on reminders (v0.0.6, 4 Dec 2026):** the result screen used to offer a "Subscribe for daily reminders" button. It was removed in v0.0.6 — the platform permission grant behind it is stale (live error: `permission not granted for [SUBSCRIBE_TO_SUBREDDIT]`), and re-granting it would require a full reinstall, which would wipe players' streaks. The server route stays in place but is unused; the daily post itself is the reminder.

> **Journeys fix (v0.0.7, 4 Dec 2026):** journey telemetry was denied 9× in live logs because `permissions.journeys` was missing from `devvit.json` — added `"journeys": true` (no other manifest change) and installed as a version update, so streaks and Redis data survived.

> **Answer notes + result riders (v0.0.8, 6 Dec 2026):** the "why it fits" note now shows under the feedback box after every answer (was Yesterday-only), the feedback pause is ~4.5s with a "Next round" skip, a correct answer plays a short WebAudio chime, and the countdown to tomorrow shows on the fresh result screen too.

## Tech

- **Devvit Web** — React 19 + Tailwind CSS 4 + Vite on the client, Hono on the server, Redis for scores/streaks/stats.
- **No external APIs, no LLM at runtime.** The question bank ships with the app; scoring and daily-set selection are deterministic pure functions (unit-tested).
- **Daily scheduler** — a Devvit cron task publishes the new game post every day at 00:00 UTC.

## Project layout

```
src/
  client/            React app (splash = feed view, game = expanded view)
  server/            Hono API routes, scheduler, flair, post creation
    data/            question-bank.json (bundled at runtime)
  shared/            API types + pure game logic (seed, scoring) + tests
```

## Commands

- `npm run dev` — playtest on Reddit (requires `devvit login` first)
- `npm run build` — build client + server
- `npm run test:unit` — unit tests for the game logic
- `npm run test:types` — TypeScript check
- `npm run lint` — ESLint
- `npm run deploy` — type-check, lint, and upload a new version

## License

Apache-2.0 — see [LICENSE](./LICENSE).
