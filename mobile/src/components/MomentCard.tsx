import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { MomentVideo } from '@/components/MomentVideo';
import { Avatar, Badge, Icon, type IconName } from '@/components/ui';
import { addComment, deleteMyComment, getComments } from '@/lib/api';
import { friendlyError, timeAgo, timeLeft } from '@/lib/format';
import type { FeedMoment, MomentComment, ReactionType } from '@/lib/types';
import { colors, fonts, radius, shadow, shadowSm, space } from '@/theme';

const REACTIONS: { type: ReactionType; icon: IconName; label: string }[] = [
  { type: 'heart', icon: 'heart-outline', label: 'Love' },
  { type: 'fire', icon: 'flame-outline', label: 'Fire' },
  { type: 'wow', icon: 'sparkles-outline', label: 'Wow' },
  { type: 'laugh', icon: 'happy-outline', label: 'Funny' },
];

export function MomentCard({
  moment,
  mediaUrl,
  authorAvatarUrl,
  counts,
  myReaction,
  onReact,
  onOpenAuthor,
  onReport,
  onGift,
  currentUserId,
  commentCount = 0,
  onCommentCountChange,
}: {
  moment: FeedMoment;
  mediaUrl: string | null;
  authorAvatarUrl?: string | null;
  counts?: Record<ReactionType, number>;
  myReaction?: ReactionType;
  onReact?: (type: ReactionType) => void;
  onOpenAuthor?: () => void;
  onReport?: () => void;
  onGift?: () => void;
  currentUserId?: string;
  commentCount?: number;
  onCommentCountChange?: (count: number) => void;
}) {
  const live = new Date(moment.expires_at).getTime() > Date.now();
  const total = REACTIONS.reduce((sum, entry) => sum + (counts?.[entry.type] ?? 0), 0);
  const hoursLeft = (new Date(moment.expires_at).getTime() - Date.now()) / 3600000;
  const timeTone = !live ? 'danger' : hoursLeft <= 12 ? 'teal' : 'lime';

  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<MomentComment[]>([]);
  const [commentsLoaded, setCommentsLoaded] = useState(false);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [commentSending, setCommentSending] = useState(false);
  const [commentError, setCommentError] = useState('');
  const shownCount = commentsLoaded ? comments.length : commentCount;

  async function loadComments() {
    setCommentError('');
    setCommentsLoading(true);
    try {
      const rows = await getComments(moment.id);
      setComments(rows);
      setCommentsLoaded(true);
      onCommentCountChange?.(rows.length);
    } catch (err) {
      setCommentError(friendlyError(err));
    } finally {
      setCommentsLoading(false);
    }
  }

  function toggleComments() {
    const next = !commentsOpen;
    setCommentsOpen(next);
    if (next && !commentsLoaded && !commentsLoading) void loadComments();
  }

  async function submitComment() {
    const content = commentText.trim();
    if (!content) {
      setCommentError('Write a comment first.');
      return;
    }
    setCommentSending(true);
    setCommentError('');
    try {
      const created = await addComment(moment.id, content);
      const next = [...comments, created];
      setComments(next);
      setCommentsLoaded(true);
      setCommentText('');
      onCommentCountChange?.(next.length);
    } catch (err) {
      setCommentError(friendlyError(err));
    } finally {
      setCommentSending(false);
    }
  }

  async function removeComment(id: string) {
    setCommentError('');
    try {
      await deleteMyComment(id);
      const next = comments.filter((item) => item.id !== id);
      setComments(next);
      onCommentCountChange?.(next.length);
    } catch (err) {
      setCommentError(friendlyError(err));
    }
  }

  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        onPress={onOpenAuthor}
        disabled={!onOpenAuthor}
        style={styles.topRow}>
        <Avatar uri={authorAvatarUrl} name={moment.display_name} size={36} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={1}>
            {moment.display_name}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            @{moment.username} · {timeAgo(moment.created_at)}
          </Text>
        </View>
        <Badge label={live ? timeLeft(moment.expires_at) : 'Ended'} tone={timeTone} />
      </Pressable>

      <View style={styles.mediaWrap}>
        {mediaUrl && moment.media_type === 'image' ? (
          <Image source={{ uri: mediaUrl }} style={styles.media} resizeMode="cover" />
        ) : mediaUrl && moment.media_type === 'video' ? (
          <MomentVideo uri={mediaUrl} style={styles.media} />
        ) : (
          <View style={[styles.media, styles.mediaFallback]}>
            <Icon name={moment.media_type === 'video' ? 'videocam-outline' : 'image-outline'} size={32} color={colors.muted} />
            <Text style={{ color: colors.muted, fontFamily: fonts.semibold, fontSize: 13 }}>
              {moment.media_type === 'video' ? 'Loading video…' : 'Loading photo…'}
            </Text>
          </View>
        )}
        {moment.media_type === 'video' ? (
          <View style={styles.videoTag}>
            <Badge label="Video · up to 10s" tone="teal" />
          </View>
        ) : null}
        {live && total >= 5 ? (
          <View style={styles.trendTag}>
            <Badge label="Trending" tone="coral" rotate="-2deg" />
          </View>
        ) : null}
      </View>

      {moment.caption ? (
        <View style={{ paddingHorizontal: 12, paddingVertical: 12 }}>
          <Text style={styles.caption}>{moment.caption}</Text>
        </View>
      ) : null}

      {commentsOpen ? (
        <View style={styles.comments}>
          {commentsLoading && !commentsLoaded ? (
            <ActivityIndicator color={colors.primary} size="small" />
          ) : comments.length === 0 ? (
            <Text style={styles.commentEmpty}>No comments yet. Start the conversation.</Text>
          ) : (
            comments.map((item) => (
              <View key={item.id} style={styles.commentRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.commentMeta} numberOfLines={1}>
                    {item.display_name} · @{item.username} · {timeAgo(item.created_at)}
                  </Text>
                  <Text style={styles.commentText}>{item.content}</Text>
                </View>
                {currentUserId === item.author_id ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Delete comment"
                    hitSlop={8}
                    onPress={() => void removeComment(item.id)}>
                    <Icon name="trash-outline" size={15} color={colors.muted} />
                  </Pressable>
                ) : null}
              </View>
            ))
          )}
          {commentError ? <Text style={styles.commentError}>{commentError}</Text> : null}
          <View style={styles.commentForm}>
            <TextInput
              value={commentText}
              onChangeText={setCommentText}
              placeholder="Add a comment…"
              placeholderTextColor={colors.muted}
              selectionColor={colors.primary}
              maxLength={300}
              editable={!commentSending}
              onSubmitEditing={() => void submitComment()}
              returnKeyType="send"
              style={styles.commentInput}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Post comment"
              disabled={commentSending || !commentText.trim()}
              onPress={() => void submitComment()}
              style={({ pressed }) => [
                styles.commentSend,
                pressed && { transform: [{ translateX: 1 }, { translateY: 1 }] },
                (commentSending || !commentText.trim()) && { opacity: 0.45 },
              ]}>
              {commentSending ? (
                <ActivityIndicator color={colors.primaryInk} size="small" />
              ) : (
                <Icon name="send" size={15} color={colors.primaryInk} />
              )}
            </Pressable>
          </View>
        </View>
      ) : null}

      <View style={styles.footer}>
        {onReact ? (
          <View style={styles.reactions}>
            {REACTIONS.map(({ type, icon, label }) => {
              const active = myReaction === type;
              return (
                <Pressable
                  key={type}
                  accessibilityRole="button"
                  accessibilityLabel={`React with ${label}`}
                  hitSlop={4}
                  onPress={() => onReact(type)}
                  style={styles.reaction}>
                  <Icon
                    name={active ? (icon.replace('-outline', '') as IconName) : icon}
                    size={18}
                    color={active ? colors.primary : colors.ink}
                  />
                  <Text style={[styles.reactionCount, active && { color: colors.primary }]}>{counts?.[type] ?? 0}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <View style={{ flex: 1 }} />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Comments (${shownCount})`}
          hitSlop={6}
          onPress={toggleComments}
          style={styles.commentButton}>
          <Icon name={commentsOpen ? 'chatbubble' : 'chatbubble-outline'} size={17} color={colors.ink} />
          <Text style={styles.reactionCount}>{shownCount}</Text>
        </Pressable>
        {onReport ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Report this moment"
            hitSlop={8}
            onPress={onReport}
            style={styles.reportButton}>
            <Icon name="flag-outline" size={16} color={colors.muted} />
          </Pressable>
        ) : null}
        {onGift ? (
          <Pressable
            accessibilityRole="button"
            onPress={onGift}
            style={({ pressed }) => [styles.giftButton, pressed && { transform: [{ translateX: 1 }, { translateY: 1 }] }]}>
            <Icon name="flower-outline" size={14} color={colors.onBlush} />
            <Text style={styles.giftText}>Send Gift</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: colors.ink,
    overflow: 'hidden',
    ...shadow,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.low,
    borderBottomWidth: 2,
    borderBottomColor: colors.ink,
  },
  name: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 20, color: colors.ink },
  meta: { fontFamily: fonts.mono, fontSize: 11, lineHeight: 15, color: colors.muted },
  mediaWrap: { backgroundColor: colors.mid, borderBottomWidth: 2, borderBottomColor: colors.ink, position: 'relative' },
  media: { width: '100%', aspectRatio: 3 / 2, backgroundColor: colors.mid },
  mediaFallback: { alignItems: 'center', justifyContent: 'center', gap: 8 },
  trendTag: { position: 'absolute', top: 10, left: 10 },
  videoTag: { position: 'absolute', top: 10, right: 10 },
  caption: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.ink },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.low,
    borderTopWidth: 2,
    borderTopColor: colors.ink,
  },
  reactions: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, flexWrap: 'wrap' },
  reaction: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 },
  reactionCount: { fontFamily: fonts.monoBold, fontSize: 11.5, lineHeight: 15, color: colors.ink, minWidth: 10 },
  reportButton: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  commentButton: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4, paddingHorizontal: 2 },
  comments: {
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.bg,
    borderTopWidth: 2,
    borderTopColor: colors.ink,
  },
  commentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  commentMeta: { fontFamily: fonts.mono, fontSize: 10.5, lineHeight: 14, color: colors.muted },
  commentText: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 19, color: colors.ink },
  commentEmpty: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.muted },
  commentError: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 17, color: colors.danger },
  commentForm: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  commentInput: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontFamily: fonts.body,
    fontSize: 13.5,
    lineHeight: 18,
    color: colors.ink,
  },
  commentSend: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.sm,
    ...shadowSm,
  },
  giftButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.blush,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.xs,
    paddingHorizontal: 8,
    paddingVertical: 5,
    ...shadowSm,
  },
  giftText: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, color: colors.onBlush },
});
