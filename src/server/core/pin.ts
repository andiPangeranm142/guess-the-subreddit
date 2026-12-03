/**
 * Pinned discussion comment for each daily game post.
 *
 * Every daily post gets one moderator-pinned comment inviting players to
 * share their score as a reply, so results gather in a single thread
 * instead of scattering across top-level comments. The comment id is
 * stored in Redis (`pincomment:{postId}`, 30-day TTL) so later shares can
 * find it without re-creating it.
 *
 * Pinning is strictly best-effort: every helper here swallows its own
 * failures and `ensurePinnedComment` never throws, so a Reddit or Redis
 * outage can never break post creation or score sharing.
 */
import { redis, reddit } from '@devvit/web/server';
import { isT1, type T1, type T3 } from '@devvit/shared-types/tid.js';

/** Text of the pinned discussion comment under every daily game post. */
export const PINNED_COMMENT_TEXT =
  '🕵️ Share your score here! Reply to this comment with your result — and tell us: which round tricked you the most today?';

/** Pinned-comment ids outlive the 48h daily keys: players share for weeks. */
export const PIN_TTL_SECONDS = 30 * 24 * 60 * 60;

export const pinnedCommentKey = (postId: string): string =>
  `pincomment:${postId}`;

export const getPinnedCommentId = async (
  postId: string
): Promise<T1 | undefined> => {
  const stored = await redis.get(pinnedCommentKey(postId));
  // A stored value that is not a comment id (corrupt data, old format)
  // is treated as missing so the comment gets re-created below.
  return isT1(stored) ? stored : undefined;
};

export const savePinnedCommentId = async (
  postId: string,
  commentId: T1
): Promise<void> => {
  const key = pinnedCommentKey(postId);
  await redis.set(key, commentId);
  await redis.expire(key, PIN_TTL_SECONDS);
};

/**
 * Return the pinned discussion comment for a post, creating + pinning it
 * (as the app, distinguished sticky by the moderator account) when it
 * does not exist yet. Returns undefined on ANY failure — callers must
 * fall back to posting top-level instead of failing.
 */
export const ensurePinnedComment = async (
  postId: T3,
  text: string
): Promise<T1 | undefined> => {
  try {
    const existing = await getPinnedCommentId(postId);
    if (existing !== undefined) {
      return existing;
    }
    const comment = await reddit.submitComment({
      id: postId,
      text,
      runAs: 'APP',
    });
    await comment.distinguish(true);
    const commentId = comment.id;
    await savePinnedCommentId(postId, commentId);
    return commentId;
  } catch (error) {
    console.error(
      `Failed to ensure pinned comment on ${postId}:`,
      error
    );
    return undefined;
  }
};
