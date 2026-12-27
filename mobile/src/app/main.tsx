import { Ionicons } from '@expo/vector-icons';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, LoadingView, Logo, Screen, type IconName } from '@/components/ui';
import { getBalance, getUnreadNotificationCount } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { runExpiryMaintenance } from '@/lib/cleanup';
import { ChatsTab } from '@/tabs/ChatsTab';
import { DiscoverTab } from '@/tabs/DiscoverTab';
import { MeTab } from '@/tabs/MeTab';
import { MomentsTab } from '@/tabs/MomentsTab';
import { colors, fonts, maxWidth, radius, shadowSm } from '@/theme';

type TabKey = 'moments' | 'discover' | 'chats' | 'me';

const NAV_ITEMS: { key: TabKey; label: string; icon: IconName; iconActive: IconName }[] = [
  { key: 'moments', label: 'Moments', icon: 'flash-outline', iconActive: 'flash' },
  { key: 'discover', label: 'Discover', icon: 'compass-outline', iconActive: 'compass' },
  { key: 'chats', label: 'Messages', icon: 'chatbubble-outline', iconActive: 'chatbubble' },
  { key: 'me', label: 'Profile', icon: 'person-outline', iconActive: 'person' },
];

export default function MainScreen() {
  const { loading, session, profile } = useAuth();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<TabKey>('moments');
  const [balance, setBalance] = useState<number | null>(null);
  const [unread, setUnread] = useState(0);

  const userId = session?.user.id ?? '';

  const refreshBalance = useCallback(() => {
    if (!userId) return;
    getBalance(userId)
      .then(setBalance)
      .catch(() => undefined);
  }, [userId]);

  const refreshUnread = useCallback(() => {
    if (!userId) return;
    getUnreadNotificationCount()
      .then(setUnread)
      .catch(() => undefined);
  }, [userId]);

  // Free storage on the free Supabase plan: remove expired media files, then refresh the badge.
  useEffect(() => {
    if (!userId) return;
    let active = true;
    runExpiryMaintenance()
      .catch(() => undefined)
      .finally(() => {
        if (active) refreshUnread();
      });
    return () => {
      active = false;
    };
  }, [userId, refreshUnread]);

  const selectTab = useCallback(
    (next: TabKey) => {
      setTab(next);
      if (next === 'me' || next === 'moments') refreshBalance();
    },
    [refreshBalance],
  );

  useFocusEffect(
    useCallback(() => {
      refreshBalance();
      refreshUnread();
      runExpiryMaintenance()
        .then(() => refreshUnread())
        .catch(() => undefined);
    }, [refreshBalance, refreshUnread]),
  );

  if (loading) return <LoadingView label="Opening LOOMA…" />;
  if (!session) return <Redirect href="/welcome" />;
  if (!profile?.onboarded_at) return <Redirect href="/onboarding" />;

  return (
    <Screen>
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 0) }]}>
        <View style={styles.topInner}>
          <Logo size={24} tag />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open points wallet"
              onPress={() => router.push('/wallet')}
              style={({ pressed }) => [styles.pointsPill, pressed && { opacity: 0.8 }]}>
              <Text style={styles.pointsText}>{balance === null ? '— PTS' : `${balance} PTS`}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
              onPress={() => router.push('/notifications')}
              style={({ pressed }) => [styles.iconButton, pressed && { transform: [{ translateX: 1 }, { translateY: 1 }] }]}>
              <Icon name="notifications-outline" size={19} color={colors.ink} />
              {unread > 0 ? (
                <View style={styles.bellBadge}>
                  <Text style={styles.bellBadgeText}>{unread > 9 ? '9+' : unread}</Text>
                </View>
              ) : null}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Safety centre"
              onPress={() => router.push('/safety')}
              style={({ pressed }) => [styles.iconButton, pressed && { transform: [{ translateX: 1 }, { translateY: 1 }] }]}>
              <Icon name="shield-checkmark-outline" size={19} color={colors.ink} />
            </Pressable>
          </View>
        </View>
      </View>

      <View style={{ flex: 1 }}>
        {tab === 'moments' ? (
          <MomentsTab
            userId={userId}
            onOpenUpload={() => router.push('/upload')}
            onOpenProfile={(id) => router.push(`/profile/${id}`)}
            onSeeAll={() => selectTab('discover')}
            onBalanceChanged={refreshBalance}
          />
        ) : null}
        {tab === 'discover' ? <DiscoverTab userId={userId} onOpenProfile={(id) => router.push(`/profile/${id}`)} /> : null}
        {tab === 'chats' ? <ChatsTab userId={userId} /> : null}
        {tab === 'me' ? (
          <MeTab userId={userId} balance={balance} onBalanceChanged={refreshBalance} onGoTab={selectTab} />
        ) : null}
      </View>

      <View style={[styles.navWrap, { paddingBottom: Math.max(insets.bottom, 0) }]}>
        <View style={styles.nav}>
          {NAV_ITEMS.slice(0, 2).map((item) => (
            <NavButton key={item.key} item={item} active={tab === item.key} onPress={() => selectTab(item.key)} />
          ))}
          <View style={styles.uploadSlot}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Create a moment"
              onPress={() => router.push('/upload')}
              style={({ pressed }) => [styles.uploadButton, pressed && styles.uploadPressed]}>
              <Ionicons name="add" size={26} color={colors.primaryInk} />
            </Pressable>
          </View>
          {NAV_ITEMS.slice(2).map((item) => (
            <NavButton key={item.key} item={item} active={tab === item.key} onPress={() => selectTab(item.key)} />
          ))}
        </View>
      </View>
    </Screen>
  );
}

function NavButton({
  item,
  active,
  onPress,
}: {
  item: { key: TabKey; label: string; icon: IconName; iconActive: IconName };
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={styles.navItem}>
      <Icon name={active ? item.iconActive : item.icon} size={23} color={active ? colors.ink : colors.muted} />
      <Text style={[styles.navLabel, active && styles.navLabelActive]}>{item.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  topBar: {
    borderBottomWidth: 2,
    borderBottomColor: colors.ink,
    backgroundColor: colors.bg,
  },
  topInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    height: 56,
    width: '100%',
    maxWidth: maxWidth + 32,
    alignSelf: 'center',
  },
  pointsPill: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
    ...shadowSm,
  },
  pointsText: { fontFamily: fonts.monoBold, fontSize: 11.5, lineHeight: 15, color: colors.ink, letterSpacing: 0.3 },
  bellBadge: {
    position: 'absolute',
    top: -7,
    right: -7,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.coral,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBadgeText: { fontFamily: fonts.monoBold, fontSize: 9.5, lineHeight: 12, color: colors.primaryInk },
  iconButton: {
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
  navWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface,
    borderTopWidth: 2,
    borderTopColor: colors.ink,
    alignItems: 'center',
  },
  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    maxWidth: maxWidth + 32,
    paddingHorizontal: 8,
    height: 64,
  },
  navItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 8 },
  navLabel: { fontFamily: fonts.semibold, fontSize: 11, lineHeight: 14, color: colors.muted },
  navLabelActive: { color: colors.ink, fontFamily: fonts.bold },
  uploadSlot: { width: 64, alignItems: 'center', justifyContent: 'center' },
  uploadButton: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    backgroundColor: colors.coral,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadowSm,
  },
  uploadPressed: { transform: [{ translateX: 2 }, { translateY: 2 }], boxShadow: 'none', elevation: 0, shadowOpacity: 0 },
});
