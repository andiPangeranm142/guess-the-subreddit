/**
 * Devvit Journeys telemetry endpoints.
 *
 * Hand-written Hono mirror of the official Express `telemetryRouter` from
 * `@devvit/analytics` (same paths, validation rules, and error shapes) —
 * the Express router cannot mount on this app's Hono server.
 *
 * Known limitation: these routes use the public server telemetry client,
 * so the `shouldNotifyClient` flag the official router forwards in its
 * responses is not replicated here. Events are still recorded server-side
 * for the Analytics dashboard and Games tab; only the instant in-webview
 * progress effect from the official router is missing.
 */
import { Hono } from 'hono';
import type { Context } from 'hono';
import { telemetry } from '@devvit/analytics/server/reddit';
import {
  TELEMETRY_UNSPECIFIED_RECEIPT,
  type JourneyReceipt,
  type TelemetryJourneyEventResponse,
  type TelemetryJourneyStartResponse,
} from '@devvit/analytics/shared/reddit';

export const telemetryRouter = new Hono();

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const invalidReceipt: JourneyReceipt = {
  status: 'JOURNEY_RECEIPT_INVALID',
  message: 'Invalid: Event payload was not recorded.',
};

type TelemetryErrorBody = {
  error: string;
  receipt: JourneyReceipt;
};

const sendBadRequest = (c: Context, error: string): Response => {
  console.warn('Telemetry router bad request:', error);
  return c.json<TelemetryErrorBody>(
    { error, receipt: invalidReceipt },
    400
  );
};

const sendServerError = (c: Context, error: unknown): Response => {
  console.error('Telemetry router error:', error);
  return c.json<TelemetryErrorBody>(
    { error: 'Internal server error', receipt: TELEMETRY_UNSPECIFIED_RECEIPT },
    500
  );
};

/** Read the JSON body, or undefined when it is missing or malformed. */
const readBody = async (c: Context): Promise<unknown> => {
  try {
    return await c.req.json();
  } catch {
    return undefined;
  }
};

type ProgressRequest = {
  journeyId: string;
  progress: number;
  action?: string;
  actionDetails?: string;
};

const toProgressRequest = (
  body: unknown
): { error: string } | { value: ProgressRequest } => {
  if (!isRecord(body)) {
    return { error: 'Expected a JSON object body.' };
  }
  const { journeyId, progress, action, actionDetails } = body;
  if (!isNonEmptyString(journeyId)) {
    return { error: 'journeyId is required.' };
  }
  if (!isNumber(progress)) {
    return { error: 'progress must be a number between 0 and 1.' };
  }
  if (progress < 0 || progress > 1) {
    return { error: 'progress must be between 0 and 1.' };
  }
  if (action !== undefined && !isNonEmptyString(action)) {
    return { error: 'action must be a non-empty string.' };
  }
  if (actionDetails !== undefined && !isNonEmptyString(actionDetails)) {
    return { error: 'actionDetails must be a non-empty string.' };
  }
  return {
    value: {
      journeyId,
      progress,
      ...(action !== undefined ? { action } : {}),
      ...(actionDetails !== undefined ? { actionDetails } : {}),
    },
  };
};

type InteractionRequest = {
  journeyId?: string;
  action: string;
  actionDetails?: string;
};

const toInteractionRequest = (
  body: unknown
): { error: string } | { value: InteractionRequest } => {
  if (!isRecord(body)) {
    return { error: 'Expected a JSON object body.' };
  }
  const { journeyId, action, actionDetails } = body;
  if (journeyId !== undefined && typeof journeyId !== 'string') {
    return { error: 'journeyId must be a string.' };
  }
  if (!isNonEmptyString(action)) {
    return { error: 'action is required.' };
  }
  if (actionDetails !== undefined && !isNonEmptyString(actionDetails)) {
    return { error: 'actionDetails must be a non-empty string.' };
  }
  return {
    value: {
      action,
      ...(isNonEmptyString(journeyId) ? { journeyId } : {}),
      ...(actionDetails !== undefined ? { actionDetails } : {}),
    },
  };
};

type EndRequest = {
  journeyId: string;
  complete?: boolean;
  game?: { win: boolean; score: number };
};

const toEndRequest = (
  body: unknown
): { error: string } | { value: EndRequest } => {
  if (!isRecord(body)) {
    return { error: 'Expected a JSON object body.' };
  }
  const { journeyId, complete, game } = body;
  if (!isNonEmptyString(journeyId)) {
    return { error: 'journeyId is required.' };
  }
  if (complete !== undefined && typeof complete !== 'boolean') {
    return { error: 'complete must be a boolean.' };
  }
  if (game !== undefined) {
    if (!isRecord(game)) {
      return { error: 'game must be an object.' };
    }
    if (game.win !== undefined && typeof game.win !== 'boolean') {
      return { error: 'game.win must be a boolean.' };
    }
    if (game.score !== undefined && !isNumber(game.score)) {
      return { error: 'game.score must be a number.' };
    }
  }
  const value: EndRequest = { journeyId };
  if (complete !== undefined) {
    value.complete = complete;
  }
  if (game !== undefined) {
    value.game = {
      win: typeof game.win === 'boolean' ? game.win : false,
      score: typeof game.score === 'number' ? game.score : 0,
    };
  }
  return { value };
};

telemetryRouter.post('/journey/start', async (c) => {
  try {
    const response = await telemetry.startJourney();
    if (!isNonEmptyString(response.journeyId)) {
      return sendServerError(c, new Error('Telemetry journey id missing'));
    }
    return c.json<TelemetryJourneyStartResponse>(response);
  } catch (error) {
    return sendServerError(c, error);
  }
});

telemetryRouter.post('/journey/progress', async (c) => {
  const request = toProgressRequest(await readBody(c));
  if ('error' in request) {
    return sendBadRequest(c, request.error);
  }
  try {
    const response = await telemetry.journeyProgress({
      journeyId: request.value.journeyId,
      progress: request.value.progress,
      ...(request.value.action !== undefined
        ? { action: request.value.action }
        : {}),
      ...(request.value.actionDetails !== undefined
        ? { actionDetails: request.value.actionDetails }
        : {}),
    });
    return c.json<TelemetryJourneyEventResponse>(response);
  } catch (error) {
    return sendServerError(c, error);
  }
});

telemetryRouter.post('/journey/interaction', async (c) => {
  const request = toInteractionRequest(await readBody(c));
  if ('error' in request) {
    return sendBadRequest(c, request.error);
  }
  try {
    const response = await telemetry.journeyInteraction({
      journeyId: request.value.journeyId ?? '',
      action: request.value.action,
      actionDetails: request.value.actionDetails ?? '',
    });
    return c.json<TelemetryJourneyEventResponse>(response);
  } catch (error) {
    return sendServerError(c, error);
  }
});

telemetryRouter.post('/journey/end', async (c) => {
  const request = toEndRequest(await readBody(c));
  if ('error' in request) {
    return sendBadRequest(c, request.error);
  }
  try {
    const response = await telemetry.endJourney({
      journeyId: request.value.journeyId,
      complete: request.value.complete ?? false,
      ...(request.value.game !== undefined
        ? { game: request.value.game }
        : {}),
    });
    return c.json<TelemetryJourneyEventResponse>(response);
  } catch (error) {
    return sendServerError(c, error);
  }
});

telemetryRouter.post('/journey/app-ready', async (c) => {
  try {
    const response = await telemetry.appReady();
    return c.json<TelemetryJourneyEventResponse>(response);
  } catch (error) {
    return sendServerError(c, error);
  }
});
