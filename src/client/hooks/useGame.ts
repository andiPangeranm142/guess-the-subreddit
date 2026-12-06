import { useCallback, useEffect, useRef, useState } from 'react';
import { showToast } from '@devvit/web/client';
import type {
  GameResult,
  Question,
  RoundResult,
  TodayResponse,
} from '../../shared/api';
import {
  applyFinishedStats,
  buildShareText,
  PERFECT_BONUS,
  QUESTIONS_PER_DAY,
} from '../../shared/game';
import { fetchToday, submitAnswer, toErrorMessage } from '../lib/api';
import { playCorrectChime } from '../lib/sound';
import {
  reportGameEnd,
  reportGameStart,
  reportProgress,
} from '../lib/telemetry';

export type GamePhase =
  'loading' | 'playing' | 'result' | 'already-played' | 'error';

export type FeedbackState = {
  selected: string;
  correct: boolean;
  correctAnswer: string;
  points: number;
  /** "Why it fits" note for this round, from the /answer response. */
  note: string;
};

/**
 * Milliseconds the feedback stays on screen before auto-advancing.
 * Long enough to read the "why it fits" note (~4.5s); the "Next round"
 * button already lets impatient players skip, so this is a maximum wait,
 * not a forced one.
 */
const FEEDBACK_MS = 4500;

export type UseGame = {
  phase: GamePhase;
  today: TodayResponse | undefined;
  question: Question | undefined;
  roundIndex: number;
  totalRounds: number;
  results: ReadonlyArray<RoundResult>;
  totalScore: number;
  feedback: FeedbackState | undefined;
  result: GameResult | undefined;
  elapsedMs: number;
  answering: boolean;
  error: string | undefined;
  /** Round number (1-based) the player resumed on, when resuming mid-game. */
  resumedRound: number | undefined;
  answer: (option: string) => Promise<void>;
  next: () => void;
  retry: () => void;
  dismissResume: () => void;
};

/**
 * Fallback result built from local rounds, used only if the server finishes
 * a game without returning a result (defensive — the contract says it does).
 */
const buildLocalResult = (
  rounds: ReadonlyArray<RoundResult>,
  streak: number,
  bestStreak: number,
  gameNumber: number
): GameResult => {
  const correctCount = rounds.filter((r) => r.correct).length;
  const sum = rounds.reduce((acc, r) => acc + r.points, 0);
  const score = sum + (correctCount === QUESTIONS_PER_DAY ? PERFECT_BONUS : 0);
  const grid = rounds.map((r) => r.correct);
  return {
    score,
    correctCount,
    grid,
    rank: undefined,
    totalPlayers: 0,
    streak,
    bestStreak,
    flairEarned: undefined,
    flairAwarded: false,
    shareText: buildShareText({
      gameNumber,
      score,
      correctCount,
      grid,
      streak,
    }),
  };
};

export const useGame = (): UseGame => {
  const [phase, setPhase] = useState<GamePhase>('loading');
  const [today, setToday] = useState<TodayResponse | undefined>(undefined);
  const [results, setResults] = useState<ReadonlyArray<RoundResult>>([]);
  const [roundIndex, setRoundIndex] = useState(0);
  const [totalScore, setTotalScore] = useState(0);
  const [feedback, setFeedback] = useState<FeedbackState | undefined>(
    undefined
  );
  const [result, setResult] = useState<GameResult | undefined>(undefined);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [answering, setAnswering] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [resumedRound, setResumedRound] = useState<number | undefined>(
    undefined
  );
  const [reloadKey, setReloadKey] = useState(0);

  // Set to Date.now() by load()/advance() before any round is played.
  const questionStartedAt = useRef<number>(0);
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  );
  const pendingResult = useRef<GameResult | undefined>(undefined);
  // True once this session's first answer has started a telemetry journey.
  const startReported = useRef(false);

  const clearAdvanceTimer = useCallback(() => {
    if (advanceTimer.current !== undefined) {
      clearTimeout(advanceTimer.current);
      advanceTimer.current = undefined;
    }
  }, []);

  useEffect(() => clearAdvanceTimer, [clearAdvanceTimer]);

  /** Apply a fetched /api/today payload to the game state machine. */
  const applyToday = useCallback((data: TodayResponse) => {
    setToday(data);
    if (data.alreadyPlayed && data.previousResult !== undefined) {
      setResult(data.previousResult);
      setResults([]);
      setTotalScore(data.previousResult.score);
      setPhase('already-played');
      return;
    }
    const answered = data.progress.length;
    const progressScore = data.progress.reduce((acc, r) => acc + r.points, 0);
    setResults(data.progress);
    setTotalScore(progressScore);
    if (answered >= data.questions.length && data.questions.length > 0) {
      // All rounds answered but the server did not flag the game as
      // played — treat it as finished with a locally built result.
      setResult(
        buildLocalResult(
          data.progress,
          data.streak,
          data.stats.bestStreak,
          data.gameNumber
        )
      );
      setPhase('result');
      return;
    }
    setRoundIndex(answered);
    if (answered > 0) {
      setResumedRound(answered + 1);
    }
    questionStartedAt.current = Date.now();
    setElapsedMs(0);
    setPhase('playing');
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchToday()
      .then((data) => {
        if (!cancelled) {
          applyToday(data);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(toErrorMessage(err));
          setPhase('error');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [applyToday, reloadKey]);

  // Tick the speed-bonus clock while a question is on screen and unanswered.
  useEffect(() => {
    if (phase !== 'playing' || feedback !== undefined) {
      return undefined;
    }
    const timer = setInterval(() => {
      setElapsedMs(Date.now() - questionStartedAt.current);
    }, 100);
    return () => clearInterval(timer);
  }, [phase, feedback, roundIndex]);

  const advance = useCallback(() => {
    clearAdvanceTimer();
    setFeedback(undefined);
    const finished = pendingResult.current;
    if (finished !== undefined) {
      pendingResult.current = undefined;
      setResult(finished);
      setTotalScore(finished.score);
      setPhase('result');
      return;
    }
    setRoundIndex((prev) => prev + 1);
    questionStartedAt.current = Date.now();
    setElapsedMs(0);
  }, [clearAdvanceTimer]);

  const answer = useCallback(
    async (option: string) => {
      if (
        phase !== 'playing' ||
        feedback !== undefined ||
        answering ||
        today === undefined
      ) {
        return;
      }
      const question = today.questions[roundIndex];
      if (question === undefined) {
        return;
      }
      const elapsed = Date.now() - questionStartedAt.current;
      setAnswering(true);
      try {
        const response = await submitAnswer({
          questionId: question.id,
          answer: option,
          elapsedMs: elapsed,
        });
        const round: RoundResult = {
          questionId: question.id,
          answer: option,
          correct: response.correct,
          correctAnswer: response.correctAnswer,
          points: response.points,
        };
        const nextResults = [...results, round];
        setResults(nextResults);
        // Telemetry: start the journey on the first answer of the session,
        // then report progress after every answer. Telemetry never throws,
        // so a failed report cannot break gameplay.
        if (!startReported.current) {
          startReported.current = true;
          reportGameStart();
        }
        reportProgress(
          nextResults.length / QUESTIONS_PER_DAY,
          'round_answered',
          `round_${nextResults.length}_${response.correct ? 'correct' : 'wrong'}`
        );
        // Anonymous players have no server-side running total (the server is
        // stateless for them), so accumulate the score locally instead.
        const runningTotal = today.anonymous
          ? nextResults.reduce((acc, r) => acc + r.points, 0)
          : response.totalScore;
        setTotalScore(runningTotal);
        setFeedback({
          selected: option,
          correct: response.correct,
          correctAnswer: response.correctAnswer,
          points: response.points,
          note: response.note,
        });
        // Chime on a correct answer. Called from the answer tap's gesture
        // chain, so the AudioContext may start; failures are swallowed.
        if (response.correct) {
          playCorrectChime();
        }
        // The server finishes logged-in games. Anonymous games finish locally
        // once all rounds are answered — the server cannot track their
        // progress, so it never returns finished:true for them.
        const allAnswered = nextResults.length >= today.questions.length;
        if (response.finished || (today.anonymous && allAnswered)) {
          pendingResult.current =
            response.result ??
            buildLocalResult(
              nextResults,
              today.streak,
              today.stats.bestStreak,
              today.gameNumber
            );
          // End the journey with the final result (not stale state): a
          // win is 3+ correct rounds out of 5.
          const finishedGame = pendingResult.current;
          if (finishedGame !== undefined) {
            reportGameEnd(finishedGame.correctCount >= 3, finishedGame.score);
          }
        }
        // A logged-in finish carries the post-game stats — refresh the
        // mount-time /today snapshot with them now, while the feedback is
        // still on screen, so the result screen (and the header streak)
        // show the finished game's numbers instead of the pre-game ones.
        const finishedStats = response.stats;
        if (response.finished && finishedStats !== undefined) {
          setToday((prev) =>
            prev === undefined
              ? prev
              : applyFinishedStats(prev, finishedStats)
          );
        }
        advanceTimer.current = setTimeout(() => advance(), FEEDBACK_MS);
      } catch {
        showToast('Something went wrong — please try again.');
      } finally {
        setAnswering(false);
      }
    },
    [phase, feedback, answering, today, roundIndex, results, advance]
  );

  const retry = useCallback(() => {
    setPhase('loading');
    setError(undefined);
    setFeedback(undefined);
    setResult(undefined);
    pendingResult.current = undefined;
    startReported.current = false;
    clearAdvanceTimer();
    setReloadKey((key) => key + 1);
  }, [clearAdvanceTimer]);

  const dismissResume = useCallback(() => {
    setResumedRound(undefined);
  }, []);

  const question =
    today === undefined ? undefined : today.questions[roundIndex];

  return {
    phase,
    today,
    question,
    roundIndex,
    totalRounds:
      today === undefined ? QUESTIONS_PER_DAY : today.questions.length,
    results,
    totalScore,
    feedback,
    result,
    elapsedMs,
    answering,
    error,
    resumedRound,
    answer,
    next: advance,
    retry,
    dismissResume,
  };
};
