import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Badge, Banner, Body, Button, EmptyState, Header, Icon, LoadingView, Page, Screen, Title, type IconName } from '@/components/ui';
import { getNotifications, markNotificationsRead } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { friendlyError, timeAgo } from '@/lib/format';
import type { AppNotification } from '@/lib/types';
import { colors, fonts, radius, shadow, space } from '@/theme';

const KIND_META: Record<AppNotification['kind'], { icon: IconName; tone: 'lime' | 'blush' | 'teal'; label: string }> = {
  video_expiring: { icon: 'time-outline', tone: 'lime', label: 'Heads-up' },
  video_removed: { icon: 'trash-outline', tone: 'blush', label: 'Cleanup' },
  system: { icon: 'notifications-outline', tone: 'teal', label: 'Update' },
};

export default function NotificationsScreen() {
  const { loading: authLoading, session } = useAuth();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [hadUnread, setHadUnread] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const next = await getNotifications(50);
      setItems(next);
      const unread = next.some((item) => !item.read_at);
      setHadUnread(unread);
      if (unread) {
        await markNotificationsRead().catch(() => undefined);
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!session) return;
      void load();
    }, [load, session]),
  );

  if (authLoading) return <LoadingView />;
  if (!session) return <Redirect href="/welcome" />;

  return (
    <Screen>
      <Header
        title="Notifications"
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/main'))}
        right={hadUnread && items.length > 0 ? <Badge label="Marked read" tone="neutral" /> : undefined}
      />
      <Page refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} contentStyle={{ paddingTop: 16, gap: 12 }}>
        {error ? <Banner kind="error" message={error} /> : null}

        {loading ? (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <ActivityIndicator color={colors.primary} size="large" />
          </View>
        ) : items.length === 0 ? (
          <EmptyState
            icon="notifications-outline"
            title="No notifications yet"
            message="We will tell you here when a video is about to be deleted and when it is removed."
            actionLabel="Back to moments"
            onAction={() => router.replace('/main')}
          />
        ) : (
          items.map((item) => {
            const meta = KIND_META[item.kind] ?? KIND_META.system;
            const isNew = !item.read_at;
            return (
              <View key={item.id} style={[styles.card, isNew && styles.cardNew]}>
                <View style={styles.topRow}>
                  <View style={[styles.iconBox, { backgroundColor: colors[meta.tone] }]}>
                    <Icon
                      name={meta.icon}
                      size={18}
                      color={meta.tone === 'lime' ? colors.onLime : meta.tone === 'blush' ? colors.onBlush : colors.onTeal}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Title size={18} style={{ lineHeight: 22 }} numberOfLines={2}>
                        {item.title}
                      </Title>
                      {isNew ? <Badge label="NEW" tone="coral" rotate="-2deg" /> : null}
                    </View>
                    <Text style={styles.meta}>
                      {meta.label.toUpperCase()} · {timeAgo(item.created_at)}
                    </Text>
                  </View>
                </View>
                {item.body ? (
                  <Body style={{ fontSize: 13.5, lineHeight: 19 }}>{item.body}</Body>
                ) : null}
              </View>
            );
          })
        )}

        {items.length > 0 ? (
          <Button
            title="Back to moments"
            variant="ghost"
            onPress={() => router.replace('/main')}
            style={{ marginTop: space.sm }}
          />
        ) : null}
      </Page>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.md,
    padding: 12,
    gap: 8,
    ...shadow,
  },
  cardNew: { borderLeftWidth: 8, borderLeftColor: colors.lime },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: { fontFamily: fonts.mono, fontSize: 10.5, lineHeight: 15, color: colors.muted },
});
