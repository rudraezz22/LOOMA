import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { MomentCard } from '@/components/MomentCard';
import { ReportDialog } from '@/components/ReportDialog';
import { Avatar, Banner, Body, Button, Chip, Dialog, EmptyState, Icon, Page, Title, type IconName } from '@/components/ui';
import {
  getBalance,
  getCommentCounts,
  getDiscover,
  getFeed,
  getReactions,
  getSettings,
  reactToMoment,
  reportContent,
  sendGift,
  type ReactionState,
} from '@/lib/api';
import { friendlyError } from '@/lib/format';
import { getSignedUrls } from '@/lib/media';
import type { DiscoverProfile, FeedMoment, GiftType, ReactionType } from '@/lib/types';
import { colors, fonts, GIFT_INFO, radius, shadow, shadowSm, space } from '@/theme';

type SortKey = 'foryou' | 'trending' | 'expiring' | 'fresh';

const SORTS: { key: SortKey; label: string }[] = [
  { key: 'foryou', label: 'For You' },
  { key: 'trending', label: 'Trending' },
  { key: 'expiring', label: 'Expiring Soon' },
  { key: 'fresh', label: 'Just In' },
];

const GIFT_TILES: { type: GiftType; bg: string; fg: string }[] = [
  { type: 'rose', bg: colors.blush, fg: colors.onBlush },
  { type: 'sunflower', bg: colors.lime, fg: colors.onLime },
  { type: 'bouquet', bg: colors.teal, fg: colors.onTeal },
];

const GIFT_ICON: Record<GiftType, IconName> = {
  rose: 'rose-outline',
  sunflower: 'flower-outline',
  bouquet: 'leaf-outline',
};

export function MomentsTab({
  userId,
  onOpenUpload,
  onOpenProfile,
  onSeeAll,
  onBalanceChanged,
}: {
  userId: string;
  onOpenUpload: () => void;
  onOpenProfile: (id: string) => void;
  onSeeAll: () => void;
  onBalanceChanged: () => void;
}) {
  const [feed, setFeed] = useState<FeedMoment[]>([]);
  const [creators, setCreators] = useState<DiscoverProfile[]>([]);
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});
  const [reactions, setReactions] = useState<ReactionState>({ counts: {}, mine: {} });
  const [commentCounts, setCommentCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [sort, setSort] = useState<SortKey>('foryou');
  const [reporting, setReporting] = useState<FeedMoment | null>(null);

  const [balance, setBalance] = useState(0);
  const [giftCosts, setGiftCosts] = useState<Record<GiftType, number>>({ rose: 10, sunflower: 25, bouquet: 50 });
  const [giftTarget, setGiftTarget] = useState<FeedMoment | null>(null);
  const [giftBusy, setGiftBusy] = useState<GiftType | ''>('');
  const [giftError, setGiftError] = useState('');
  const [giftNotice, setGiftNotice] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [nextFeed, nextCreators, settings, nextBalance] = await Promise.all([
        getFeed(40),
        getDiscover(4).catch(() => [] as DiscoverProfile[]),
        getSettings().catch(() => null),
        getBalance(userId),
      ]);
      setFeed(nextFeed);
      setCreators(nextCreators);
      setBalance(nextBalance);
      if (settings) setGiftCosts(settings.gift_costs);
      const [nextReactions, nextCommentCounts, urls] = await Promise.all([
        getReactions(nextFeed.map((m) => m.id), userId),
        getCommentCounts(nextFeed.map((m) => m.id)).catch(() => ({}) as Record<string, number>),
        getSignedUrls([
          ...nextFeed.map((m) => m.media_path),
          ...nextFeed.map((m) => m.avatar_path).filter((p): p is string => Boolean(p)),
          ...nextCreators.map((p) => p.avatar_path).filter((p): p is string => Boolean(p)),
        ]),
      ]);
      setReactions(nextReactions);
      setCommentCounts(nextCommentCounts);
      setMediaUrls(urls);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function handleReact(moment: FeedMoment, type: ReactionType) {
    setError('');
    try {
      const result = await reactToMoment(moment.id, type);
      setReactions((current) => ({
        mine: { ...current.mine, [moment.id]: result.my_reaction },
        counts: {
          ...current.counts,
          [moment.id]: {
            heart: result.counts.heart ?? 0,
            fire: result.counts.fire ?? 0,
            wow: result.counts.wow ?? 0,
            laugh: result.counts.laugh ?? 0,
          },
        },
      }));
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  function openGift(moment: FeedMoment) {
    setGiftTarget(moment);
    setGiftError('');
    setGiftNotice('');
    getBalance(userId)
      .then(setBalance)
      .catch(() => undefined);
  }

  async function handleGift(type: GiftType) {
    if (!giftTarget) return;
    setGiftError('');
    setGiftNotice('');
    setGiftBusy(type);
    try {
      const result = await sendGift(giftTarget.author_id, type);
      const next = Math.max(0, balance - result.points_spent);
      setBalance(next);
      setGiftNotice(`Sent ${GIFT_INFO[type].name} (-${result.points_spent} pts). Remaining balance: ${next} PTS.`);
      onBalanceChanged();
    } catch (err) {
      setGiftError(friendlyError(err));
    } finally {
      setGiftBusy('');
    }
  }

  const totalReactions = useCallback(
    (moment: FeedMoment) => {
      const counts = reactions.counts[moment.id];
      if (!counts) return 0;
      return (counts.heart ?? 0) + (counts.fire ?? 0) + (counts.wow ?? 0) + (counts.laugh ?? 0);
    },
    [reactions.counts],
  );

  const sortedFeed = [...feed].sort((a, b) => {
    if (sort === 'trending') return totalReactions(b) - totalReactions(a);
    if (sort === 'expiring') return new Date(a.expires_at).getTime() - new Date(b.expires_at).getTime();
    if (sort === 'fresh') return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    return 0;
  });

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  return (
    <>
      <View style={styles.masthead}>
        <View style={styles.mastheadInner}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
              <Title size={32} style={{ lineHeight: 34 }}>
                The internet, happening
              </Title>
              <View style={styles.nowSticker}>
                <Text style={styles.nowStickerText}>NOW</Text>
              </View>
            </View>
            <View style={styles.liveCount}>
              <Text style={styles.liveCountText}>{feed.length} LIVE</Text>
            </View>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 12, paddingBottom: 2 }}>
            {SORTS.map((item) => (
              <Chip key={item.key} label={item.label} selected={sort === item.key} onPress={() => setSort(item.key)} />
            ))}
          </ScrollView>
        </View>
      </View>

      <Page refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} contentStyle={{ paddingTop: 16 }}>
        {error ? (
          <View style={{ gap: space.sm, marginBottom: space.lg }}>
            <Banner kind="error" message={error} />
            <Button title="Try again" variant="ghost" small onPress={() => void load()} />
          </View>
        ) : null}

        {feed.length === 0 ? (
          <EmptyState
            icon="flash-outline"
            title="No live moments yet"
            message="Be the first to share a snapshot of your day. Approved moments earn points."
            actionLabel="Share a moment"
            onAction={onOpenUpload}
          />
        ) : (
          <View style={{ gap: 24 }}>
            {sortedFeed.map((moment, index) => (
              <View key={moment.id} style={{ gap: 24 }}>
                <MomentCard
                  moment={moment}
                  mediaUrl={mediaUrls[moment.media_path] ?? null}
                  authorAvatarUrl={moment.avatar_path ? mediaUrls[moment.avatar_path] ?? null : null}
                  counts={reactions.counts[moment.id]}
                  myReaction={reactions.mine[moment.id]}
                  onReact={(type) => void handleReact(moment, type)}
                  onOpenAuthor={() => onOpenProfile(moment.author_id)}
                  onReport={() => setReporting(moment)}
                  onGift={() => openGift(moment)}
                  currentUserId={userId}
                  commentCount={commentCounts[moment.id] ?? 0}
                  onCommentCountChange={(count) =>
                    setCommentCounts((current) => ({ ...current, [moment.id]: count }))
                  }
                />

                {index === 0 && creators.length > 0 ? (
                  <View style={styles.creatorsBand}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <Title size={22} style={{ flex: 1 }}>
                        Active near your interests
                      </Title>
                      <Pressable accessibilityRole="button" onPress={onSeeAll} hitSlop={8}>
                        <Text style={styles.seeAll}>See all</Text>
                      </Pressable>
                    </View>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                      {creators.slice(0, 4).map((person) => (
                        <Pressable
                          key={person.user_id}
                          accessibilityRole="button"
                          onPress={() => onOpenProfile(person.user_id)}
                          style={({ pressed }) => [styles.creatorTile, pressed && { opacity: 0.85 }]}>
                          <Avatar
                            uri={person.avatar_path ? mediaUrls[person.avatar_path] ?? null : null}
                            name={person.display_name}
                            size={38}
                          />
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={styles.creatorName} numberOfLines={1}>
                              {person.display_name}
                            </Text>
                            <Text style={styles.creatorMeta} numberOfLines={1}>
                              {person.shared_interests > 0
                                ? `${person.shared_interests} SHARED`
                                : (person.interests[0] ?? 'NEW').toUpperCase()}
                            </Text>
                          </View>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        )}
      </Page>

      <Dialog
        visible={Boolean(giftTarget)}
        onClose={() => {
          setGiftTarget(null);
          setGiftNotice('');
          setGiftError('');
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, borderBottomWidth: 2, borderBottomColor: colors.ink, paddingBottom: 10 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Title size={24}>Send virtual gift</Title>
            <Body muted>
              To {giftTarget?.display_name ?? 'them'} · Balance: {balance} PTS
            </Body>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close gift picker"
            onPress={() => setGiftTarget(null)}
            style={({ pressed }) => [styles.sheetClose, pressed && { opacity: 0.8 }]}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 16, color: colors.ink }}>✕</Text>
          </Pressable>
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {GIFT_TILES.map((tile) => {
            const cost = giftCosts[tile.type] ?? 0;
            const info = GIFT_INFO[tile.type];
            const short = balance < cost;
            return (
              <Pressable
                key={tile.type}
                accessibilityRole="button"
                disabled={Boolean(giftBusy)}
                onPress={() => void handleGift(tile.type)}
                style={({ pressed }) => [
                  styles.giftTile,
                  { backgroundColor: tile.bg },
                  pressed && { transform: [{ translateX: 1 }, { translateY: 1 }] },
                  short && { opacity: 0.55 },
                ]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={{ fontFamily: fonts.bold, fontSize: 16, lineHeight: 20, color: tile.fg }}>{info.name}</Text>
                  {giftBusy === tile.type ? (
                    <ActivityIndicator color={tile.fg} size="small" />
                  ) : (
                    <Icon name={GIFT_ICON[tile.type]} size={18} color={tile.fg} />
                  )}
                </View>
                <Text style={{ fontFamily: fonts.monoBold, fontSize: 12, lineHeight: 16, color: tile.fg }}>{cost} PTS</Text>
                {short ? (
                  <Text style={{ fontFamily: fonts.semibold, fontSize: 11, lineHeight: 15, color: tile.fg }}>
                    Need {cost - balance} more pts
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        {giftNotice ? <Banner kind="success" message={giftNotice} /> : null}
        {giftError ? <Banner kind="error" message={giftError} /> : null}

        <Body muted style={{ fontSize: 12, lineHeight: 17 }}>
          Virtual gifts have no cash value and never imply a response. Spending points never lowers your reputation.
        </Body>
      </Dialog>

      <ReportDialog
        visible={Boolean(reporting)}
        title="Report this moment"
        onClose={() => setReporting(null)}
        onSubmit={async (reason, details) => {
          if (!reporting) return;
          await reportContent({ targetType: 'moment', targetId: reporting.id, reason, details });
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  masthead: {
    backgroundColor: colors.lime,
    borderBottomWidth: 2,
    borderBottomColor: colors.ink,
  },
  mastheadInner: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
  },
  nowSticker: {
    backgroundColor: colors.bg,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 1,
    transform: [{ rotate: '-2deg' }],
  },
  nowStickerText: { fontFamily: fonts.display, fontSize: 24, lineHeight: 30, color: colors.ink, letterSpacing: 0.6 },
  liveCount: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.ink,
    borderRadius: radius.xs,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  liveCountText: { fontFamily: fonts.monoBold, fontSize: 11, lineHeight: 15, color: colors.ink },
  creatorsBand: {
    backgroundColor: colors.blush,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.md,
    padding: 12,
    gap: 12,
    ...shadow,
  },
  seeAll: { fontFamily: fonts.bold, fontSize: 12.5, color: colors.onBlush, textDecorationLine: 'underline' },
  creatorTile: {
    width: '47.5%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.sm,
    padding: 8,
  },
  creatorName: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 18, color: colors.ink },
  creatorMeta: { fontFamily: fonts.mono, fontSize: 10.5, lineHeight: 14, color: colors.muted },
  sheetClose: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  giftTile: {
    width: '47.5%',
    flexGrow: 1,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.sm,
    padding: 12,
    gap: 6,
    ...shadowSm,
  },
});
