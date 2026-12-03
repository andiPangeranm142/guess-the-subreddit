/**
 * Thin wrapper around the Devvit Journeys client telemetry
 * (`@devvit/analytics/client/reddit`).
 *
 * Module-level once-guards keep start/app-ready/end to a single call per
 * page load, and every call swallows its own errors: telemetry must NEVER
 * break gameplay, so a failed request only logs a warning.
 */
import { telemetry } from '@devvit/analytics/client/reddit';

let appReadyReported = false;
let gameStarted = false;
let gameEnded = false;

/** Fire-and-forget a telemetry promise; log failures, never throw. */
const swallow = (promise: Promise<unknown>): void => {
  promise.catch((error: unknown) => {
    console.warn('Telemetry failed:', error);
  });
};

/** Signal that the app is ready and visible to the user. Once per load. */
export const reportAppReady = (): void => {
  if (appReadyReported) {
    return;
  }
  appReadyReported = true;
  swallow(telemetry.appReady());
};

/** Start a journey on the first answer of a session. Once per load. */
export const reportGameStart = (): void => {
  if (gameStarted) {
    return;
  }
  gameStarted = true;
  swallow(telemetry.startJourney());
};

/** Record progress after an answer (progress is 0..1 across the 5 rounds). */
export const reportProgress = (
  progress: number,
  action: string,
  actionDetails: string
): void => {
  swallow(telemetry.progress({ progress, action, actionDetails }));
};

/** End the journey when the game finishes. Once per load. */
export const reportGameEnd = (win: boolean, score: number): void => {
  if (gameEnded) {
    return;
  }
  gameEnded = true;
  swallow(telemetry.endJourney({ complete: true, game: { win, score } }));
};

/** Record a lightweight interaction (e.g. sharing the score). */
export const reportInteraction = (
  action: string,
  actionDetails?: string
): void => {
  swallow(
    telemetry.interaction(
      actionDetails === undefined
        ? { action }
        : { action, actionDetails }
    )
  );
};
