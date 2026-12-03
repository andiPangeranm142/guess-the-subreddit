/**
 * Creates the daily game post: a dated custom post whose postData carries
 * the UTC date and game number, so the client always knows which day's game
 * a post belongs to.
 */
import { reddit } from '@devvit/web/server';
import { gameNumberForDate, utcDateString } from '../../shared/game';
import { ensurePinnedComment, PINNED_COMMENT_TEXT } from './pin';

export const createPost = async () => {
  const date = utcDateString();
  const gameNumber = gameNumberForDate(date);
  const post = await reddit.submitCustomPost({
    title: `🕵️ Guess the Subreddit #${gameNumber} — Can you name all 5?`,
    entry: 'default',
    postData: { date, gameNumber },
  });
  // Best-effort: the pinned discussion comment must never break post
  // creation — a pinning failure is logged and the post stands alone.
  try {
    await ensurePinnedComment(post.id, PINNED_COMMENT_TEXT);
  } catch (error) {
    console.error(
      `Failed to pin discussion comment on new post ${post.id}:`,
      error
    );
  }
  return post;
};
