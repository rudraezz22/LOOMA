import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Avatar, Badge, Banner, Body, Button, EmptyState, Icon, Kicker, Title, type IconName } from '@/components/ui';
import { getMyMoments, getProfilesByIds, getReceivedGifts, getWallet, updateMyProfile } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ageBandLabel, formatDate, friendlyError, signedAmount, timeAgo } from '@/lib/format';
import { getSignedUrls, useSignedUrl } from '@/lib/media';
import type { GiftType, MyMoment, PointTransaction, PublicProfile } from '@/lib/types';
import { colors, fonts, GIFT_INFO, maxWidth, radius, shadow, shadowSm, space } from '@/theme';

const KIND_LABEL: Record<string, string> = {
  welcome_grant: 'Welcome Balance',
  moment_award: 'Approved Moment Upload',
  reaction_award: 'New Reaction Reward',
  gift_sent: 'Gift Sent',
  reversal: 'Points Reversal',
  admin_adjustment: 'Balance Adjustment',
};

const PREFERENCES = [
  { value: 'boys', label: 'Boys' },
  { value: 'girls', label: 'Girls' },
  { value: 'everyone', label: 'Everyone' },
  { value: 'undisclosed', label: 'Prefer not to say' },
];

export function MeTab({
  userId,
  balance,
  onBalanceChanged,
  onGoTab,
}: {
  userId: string;
  balance: number | null;
  onBalanceChanged: () => void;
  onGoTab: (tab: 'moments') => void;
}) {
  const { profile, refreshProfile, signOut } = useAuth();
  const [moments, setMoments] = useState<MyMoment[]>([]);
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});
  const [transactions, setTransactions] = useState<PointTransaction[]>([]);
  const [gifts, setGifts] = useState<{ id: string; sender_id: string; gift_type: GiftType; created_at: string }[]>([]);
  const [senders, setSenders] = useState<Record<string, PublicProfile>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [busyPref, setBusyPref] = useState('');
  const avatarUrl = useSignedUrl(profile?.avatar_path ?? null);

  const load = useCallback(async () => {
    setError('');
    try {
      const [wallet, myMoments, received] = await Promise.all([
        getWallet(userId),
        getMyMoments(userId),
        getReceivedGifts(userId),
      ]);
      setTransactions(wallet.transactions);
      setMoments(myMoments);
      setGifts(received);
      const senderMap = await getProfilesByIds(received.map((g) => g.sender_id));
      setSenders(senderMap);
      const urls = await getSignedUrls([
        ...myMoments.map((m) => m.media_path),
        ...Object.values(senderMap).map((p) => p.avatar_path),
      ]);
      setMediaUrls(urls);
      onBalanceChanged();
      await refreshProfile();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId, onBalanceChanged, refreshProfile]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function handleSignOut() {
    await signOut();
    router.replace('/welcome');
  }

  async function pickPreference(value: string) {
    if (!profile || busyPref) return;
    setBusyPref(value);
    setError('');
    try {
      await updateMyProfile({
        displayName: profile.display_name,
        bio: profile.bio,
        interests: profile.interests,
        messagePermission: profile.privacy_settings?.message_permission ?? 'requests',
        discoveryPreference: value,
        avatarPath: profile.avatar_path ?? null,
      });
      await refreshProfile();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusyPref('');
    }
  }

  if (loading || !profile) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  const liveMoments = moments.filter((m) => m.moderation_status === 'approved' && new Date(m.expires_at).getTime() > Date.now());

  const links: { label: string; icon: IconName; onPress: () => void }[] = [
    { label: 'Wallet & points history', icon: 'wallet-outline', onPress: () => router.push('/wallet') },
    { label: 'Blocked Accounts & Reports', icon: 'shield-checkmark-outline', onPress: () => router.push('/safety') },
    { label: 'Community Guidelines & Privacy', icon: 'document-text-outline', onPress: () => router.push('/safety') },
  ];
  if (profile.role === 'admin') {
    links.push({ label: 'Moderation queue', icon: 'options-outline', onPress: () => router.push('/admin') });
  }

  return (
    <ScrollView
      style={{ flex: 1 }}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void load();
          }}
          tintColor={colors.primary}
          colors={[colors.primary]}
          progressBackgroundColor={colors.surface}
        />
      }>
      <View style={styles.identityBand}>
        <View style={styles.bandInner}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ borderRadius: 64, ...shadowSm }}>
              <Avatar uri={avatarUrl} name={profile.display_name} size={64} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Title size={24} numberOfLines={1} style={{ lineHeight: 27 }}>
                {profile.display_name}
              </Title>
              <Text style={styles.monoMeta} numberOfLines={1}>
                @{profile.username} · {ageBandLabel(profile.age_band)}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit profile"
              onPress={() => router.push('/edit-profile')}
              style={({ pressed }) => [styles.editButton, pressed && { opacity: 0.8 }]}>
              <Icon name="pencil-outline" size={18} color={colors.ink} />
            </Pressable>
          </View>

          <Body style={{ fontSize: 14, lineHeight: 20 }}>
            {profile.bio ? profile.bio : 'No bio yet. Tell people what you are into.'}
          </Body>

          {profile.interests.length > 0 ? (
            <Text style={styles.interestLine} numberOfLines={2}>
              {profile.interests.map((item) => `#${item.toUpperCase()}`).join('  ')}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.content}>
        {error ? <Banner kind="error" message={error} /> : null}

        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/wallet')}
            style={({ pressed }) => [styles.statCard, { backgroundColor: colors.lime }, pressed && styles.pressed]}>
            <Text style={styles.statLabel}>Points Wallet</Text>
            <Text style={styles.statValue}>{balance ?? 0} PTS</Text>
            <Text style={styles.statNote}>Spend on virtual gifts</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => onGoTab('moments')}
            style={({ pressed }) => [styles.statCard, { backgroundColor: colors.teal }, pressed && styles.pressed]}>
            <Text style={styles.statLabel}>Live Moments</Text>
            <Text style={styles.statValue}>{liveMoments.length}</Text>
            <Text style={styles.statNote}>Up to 48h of live moments</Text>
          </Pressable>
        </View>

        <View style={{ gap: 12 }}>
          <SectionHead title="Recent activity" right="Ledger" onRight={() => router.push('/wallet')} />
          {transactions.length === 0 ? (
            <Body muted>Your points history will show here.</Body>
          ) : (
            <View style={styles.listCard}>
              {transactions.slice(0, 3).map((tx, index) => (
                <View key={tx.id} style={[styles.txRow, index > 0 && styles.rowDivider]}>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={styles.rowTitle}>{KIND_LABEL[tx.kind] ?? 'Points'}</Text>
                    <Text style={styles.rowSub} numberOfLines={1}>
                      {formatDate(tx.created_at)} · {tx.reason}
                    </Text>
                  </View>
                  <Text style={[styles.amount, tx.amount > 0 ? { color: colors.success } : { color: colors.ink }]}>
                    {signedAmount(tx.amount)} PTS
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>

        <View style={{ gap: 12 }}>
          <SectionHead title="Your moments" right="New +" onRight={() => router.push('/upload')} />
          {moments.length === 0 ? (
            <EmptyState
              icon="camera-outline"
              title="You have not posted yet"
              message="Share a photo or a 10-second video. It stays live for a short time and earns points when approved."
              actionLabel="Share a moment"
              onAction={() => router.push('/upload')}
            />
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {moments.slice(0, 9).map((moment) => {
                const live = new Date(moment.expires_at).getTime() > Date.now();
                return (
                  <View key={moment.id} style={styles.thumbWrap}>
                    <View style={styles.thumb}>
                      {moment.media_type === 'video' ? (
                        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, backgroundColor: colors.teal }}>
                          <Icon name="videocam-outline" size={22} color={colors.onTeal} />
                          <Text style={{ fontFamily: fonts.monoBold, fontSize: 9, color: colors.onTeal }}>VIDEO</Text>
                        </View>
                      ) : mediaUrls[moment.media_path] ? (
                        <Image source={{ uri: mediaUrls[moment.media_path] }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                      ) : (
                        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                          <Icon name="image-outline" size={22} color={colors.muted} />
                        </View>
                      )}
                      <View style={{ position: 'absolute', top: 4, left: 4 }}>
                        {moment.moderation_status === 'approved' ? (
                          <Badge label={live ? 'Live' : 'Ended'} tone={live ? 'lime' : 'neutral'} />
                        ) : moment.moderation_status === 'pending' ? (
                          <Badge label="Review" tone="blush" />
                        ) : (
                          <Badge label="Removed" tone="danger" />
                        )}
                      </View>
                    </View>
                    <Text style={styles.thumbMeta}>{timeAgo(moment.created_at)}</Text>
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {gifts.length > 0 ? (
          <View style={{ gap: 12 }}>
            <SectionHead title="Gifts received" />
            <View style={styles.listCard}>
              {gifts.slice(0, 5).map((gift, index) => (
                <View key={gift.id} style={[styles.txRow, index > 0 && styles.rowDivider]}>
                  <View style={styles.giftIcon}>
                    <Icon name="flower-outline" size={18} color={colors.onBlush} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {GIFT_INFO[gift.gift_type]?.name ?? 'Gift'} from {senders[gift.sender_id]?.display_name ?? 'someone'}
                    </Text>
                    <Text style={styles.rowSub}>{timeAgo(gift.created_at)} · No cash value</Text>
                  </View>
                  <Badge label="Gift" tone="blush" />
                </View>
              ))}
            </View>
          </View>
        ) : null}

        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Title size={22} style={{ flex: 1 }}>
              Private discovery
            </Title>
            <Badge label="Private only" tone="neutral" />
          </View>
          <Body muted>
            Who would you like to discover more? This preference is never shown on your public profile.
          </Body>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {PREFERENCES.map((option) => {
              const selected = profile.discovery_preference === option.value;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected, busy: busyPref === option.value }}
                  disabled={Boolean(busyPref)}
                  onPress={() => void pickPreference(option.value)}
                  style={({ pressed }) => [
                    styles.prefButton,
                    selected && styles.prefButtonActive,
                    selected && shadowSm,
                    pressed && { opacity: 0.85 },
                  ]}>
                  <Text style={[styles.prefButtonText, selected && { color: colors.onLime }]}>
                    {busyPref === option.value ? 'Saving…' : option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.linkCard}>
          {links.map((item, index) => (
            <Pressable
              key={item.label}
              accessibilityRole="button"
              onPress={item.onPress}
              style={({ pressed }) => [styles.linkRow, index > 0 && styles.rowDivider, pressed && { backgroundColor: colors.low }]}>
              <Icon name={item.icon} size={18} color={colors.ink} />
              <Text style={styles.linkText}>{item.label}</Text>
              <Icon name="chevron-forward" size={17} color={colors.muted} />
            </Pressable>
          ))}
        </View>

        <Button title="Sign out" icon="log-out-outline" variant="ghost" onPress={() => void handleSignOut()} />
      </View>
    </ScrollView>
  );
}

function SectionHead({ title, right, onRight }: { title: string; right?: string; onRight?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <Title size={22} style={{ flex: 1 }}>
        {title}
      </Title>
      {right && onRight ? (
        <Pressable accessibilityRole="button" onPress={onRight} hitSlop={8}>
          <Text style={styles.sectionAction}>{right}</Text>
        </Pressable>
      ) : right ? (
        <Kicker>{right}</Kicker>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  identityBand: {
    backgroundColor: colors.low,
    borderBottomWidth: 2,
    borderBottomColor: colors.ink,
  },
  bandInner: {
    width: '100%',
    maxWidth: maxWidth + 32,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingVertical: 16,
    gap: 10,
  },
  monoMeta: { fontFamily: fonts.mono, fontSize: 11.5, lineHeight: 16, color: colors.muted, marginTop: 3 },
  editButton: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadowSm,
  },
  interestLine: { fontFamily: fonts.mono, fontSize: 11, lineHeight: 17, color: colors.muted },
  content: {
    width: '100%',
    maxWidth: maxWidth + 32,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 128,
    gap: 24,
  },
  statCard: {
    flex: 1,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.md,
    padding: 12,
    gap: 4,
    ...shadow,
  },
  pressed: { transform: [{ translateX: 2 }, { translateY: 2 }], boxShadow: 'none', elevation: 0, shadowOpacity: 0 },
  statLabel: { fontFamily: fonts.monoBold, fontSize: 10.5, lineHeight: 14, letterSpacing: 0.4, color: colors.ink, textTransform: 'uppercase' },
  statValue: { fontFamily: fonts.display, fontSize: 32, lineHeight: 36, color: colors.ink, letterSpacing: 0.3 },
  statNote: { fontFamily: fonts.semibold, fontSize: 11.5, lineHeight: 15, color: colors.ink },
  listCard: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.md,
    overflow: 'hidden',
    ...shadow,
  },
  txRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 11 },
  rowDivider: { borderTopWidth: 2, borderTopColor: colors.ink },
  rowTitle: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 19, color: colors.ink },
  rowSub: { fontFamily: fonts.mono, fontSize: 10.5, lineHeight: 15, color: colors.muted },
  amount: { fontFamily: fonts.monoBold, fontSize: 12, lineHeight: 16 },
  thumbWrap: { width: '31.4%', gap: 4 },
  thumb: {
    aspectRatio: 1,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.mid,
    overflow: 'hidden',
    ...shadowSm,
  },
  thumbMeta: { fontFamily: fonts.mono, fontSize: 10, lineHeight: 13, color: colors.muted },
  giftIcon: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.blush,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionAction: { fontFamily: fonts.bold, fontSize: 12.5, lineHeight: 17, color: colors.primary, textDecorationLine: 'underline' },
  prefButton: {
    width: '48%',
    flexGrow: 1,
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.sm,
  },
  prefButtonActive: { backgroundColor: colors.lime },
  prefButtonText: { fontFamily: fonts.bold, fontSize: 13.5, lineHeight: 18, color: colors.ink },
  linkCard: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.md,
    overflow: 'hidden',
    ...shadow,
  },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 13 },
  linkText: { flex: 1, fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: colors.ink },
});
