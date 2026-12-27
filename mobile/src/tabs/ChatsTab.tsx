import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { ReportDialog } from '@/components/ReportDialog';
import { Avatar, Badge, Banner, Body, Button, EmptyState, Icon, Page, Title } from '@/components/ui';
import { getProfilesByIds, getRequests, reportContent, respondToRequest } from '@/lib/api';
import { friendlyError, timeAgo } from '@/lib/format';
import { getSignedUrls } from '@/lib/media';
import type { MessageRequest, PublicProfile } from '@/lib/types';
import { colors, fonts, maxWidth, radius, shadow, space } from '@/theme';

type Tab = 'inbox' | 'requests';

export function ChatsTab({ userId }: { userId: string }) {
  const [requests, setRequests] = useState<MessageRequest[]>([]);
  const [profiles, setProfiles] = useState<Record<string, PublicProfile>>({});
  const [avatars, setAvatars] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [tab, setTab] = useState<Tab>('inbox');
  const [reportTarget, setReportTarget] = useState<PublicProfile | null>(null);
  const [notice, setNotice] = useState('');
  const pickedInitial = useRef(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const next = await getRequests(userId);
      setRequests(next);
      if (!pickedInitial.current) {
        pickedInitial.current = true;
        if (next.some((r) => r.recipient_id === userId && r.status === 'pending')) setTab('requests');
      }
      const otherIds = next.map((r) => (r.sender_id === userId ? r.recipient_id : r.sender_id));
      const map = await getProfilesByIds(otherIds);
      setProfiles(map);
      setAvatars(await getSignedUrls(Object.values(map).map((p) => p.avatar_path)));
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

  async function handleRequest(request: MessageRequest, accept: boolean) {
    setBusyId(request.id);
    setError('');
    setNotice('');
    try {
      await respondToRequest(request.id, accept);
      const other = profiles[request.sender_id];
      setNotice(
        accept
          ? `Request accepted. ${other?.display_name ?? 'They'} is now in your conversations.`
          : `Request declined. ${other?.display_name ?? 'They'} will not be told.`,
      );
      await load();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusyId('');
    }
  }

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  const incoming = requests.filter((r) => r.recipient_id === userId && r.status === 'pending');
  const threads = requests.filter((r) => r.status === 'accepted');
  const declined = requests.filter((r) => r.status === 'declined');

  return (
    <>
      <View style={styles.headerBand}>
        <View style={styles.headerInner}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Title size={32}>Messages</Title>
            <Badge label="Free · Consent-first" tone="success" />
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TabButton label={`Conversations (${threads.length})`} active={tab === 'inbox'} onPress={() => setTab('inbox')} />
            <TabButton label={`Requests (${incoming.length})`} active={tab === 'requests'} onPress={() => setTab('requests')} />
          </View>
        </View>
      </View>

      <Page refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} contentStyle={{ paddingTop: 16, gap: space.md }}>
        {error ? (
          <View style={{ gap: space.sm }}>
            <Banner kind="error" message={error} />
            <Button title="Try again" variant="ghost" small onPress={() => void load()} />
          </View>
        ) : null}
        {notice ? <Banner kind="success" message={notice} /> : null}

        {tab === 'requests' ? (
          <>
            <View style={styles.safetyStrip}>
              <Icon name="shield-checkmark-outline" size={18} color={colors.onBlush} />
              <Text style={styles.safetyText}>
                You control who can message you. No adult-minor messaging is ever permitted.
              </Text>
            </View>

            {incoming.length === 0 ? (
              <EmptyState
                icon="mail-open-outline"
                title="No requests"
                message="When someone asks to chat, their request shows here first. You choose to accept or decline."
              />
            ) : (
              incoming.map((request) => {
                const other = profiles[request.sender_id];
                return (
                  <View key={request.id} style={styles.requestCard}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <Avatar
                        uri={other?.avatar_path ? avatars[other.avatar_path] ?? null : null}
                        name={other?.display_name ?? '?'}
                        size={44}
                      />
                      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                        <Text style={styles.personName} numberOfLines={1}>
                          {other?.display_name ?? 'New request'}
                        </Text>
                        <Text style={styles.meta} numberOfLines={1}>
                          @{other?.username ?? 'unknown'} · {timeAgo(request.created_at)}
                        </Text>
                      </View>
                      {other ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Block or report ${other.display_name}`}
                          hitSlop={6}
                          onPress={() => {
                            setNotice('');
                            setReportTarget(other);
                          }}
                          style={styles.flagButton}>
                          <Icon name="flag-outline" size={17} color={colors.muted} />
                        </Pressable>
                      ) : null}
                    </View>

                    <Text style={styles.requestHint}>
                      @{other?.username ?? 'someone'} wants to start a conversation with you.
                    </Text>

                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Button
                        title="Accept Request"
                        variant="secondary"
                        small
                        style={{ flex: 1 }}
                        loading={busyId === request.id}
                        onPress={() => void handleRequest(request, true)}
                      />
                      <Button
                        title="Decline"
                        variant="ghost"
                        small
                        style={{ flex: 1 }}
                        disabled={busyId === request.id}
                        onPress={() => void handleRequest(request, false)}
                      />
                    </View>
                  </View>
                );
              })
            )}
          </>
        ) : (
          <>
            {threads.length === 0 ? (
              <EmptyState
                icon="chatbubbles-outline"
                title="No chats yet"
                message="Open a profile from Discover or a moment and say hello. They choose whether to accept."
              />
            ) : (
              threads.map((request) => {
                const otherId = request.sender_id === userId ? request.recipient_id : request.sender_id;
                const other = profiles[otherId];
                return (
                  <Pressable
                    key={request.id}
                    accessibilityRole="button"
                    onPress={() => router.push(`/chat/${request.id}`)}
                    style={({ pressed }) => [styles.threadCard, pressed && { opacity: 0.9 }]}>
                    <Avatar
                      uri={other?.avatar_path ? avatars[other.avatar_path] ?? null : null}
                      name={other?.display_name ?? '?'}
                      size={46}
                    />
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text style={styles.personName} numberOfLines={1}>
                          {other?.display_name ?? 'Conversation'}
                        </Text>
                        <Text style={styles.meta}>{timeAgo(request.created_at)}</Text>
                      </View>
                      <Body muted style={{ fontSize: 13 }} numberOfLines={1}>
                        @{other?.username ?? 'unknown'} · accepted {timeAgo(request.responded_at ?? request.created_at)}
                      </Body>
                    </View>
                    <Icon name="chevron-forward" size={18} color={colors.muted} />
                  </Pressable>
                );
              })
            )}

            {declined.length > 0 ? (
              <Body muted style={{ fontSize: 12, marginTop: space.sm }}>
                {declined.length} declined {declined.length === 1 ? 'request is' : 'requests are'} hidden. Declined
                requests cannot be reopened.
              </Body>
            ) : null}
          </>
        )}
      </Page>

      <ReportDialog
        visible={Boolean(reportTarget)}
        title={`Report @${reportTarget?.username ?? 'user'}`}
        onClose={() => setReportTarget(null)}
        onSubmit={async (reason, details) => {
          if (!reportTarget) return;
          await reportContent({ targetType: 'user', targetId: reportTarget.user_id, reason, details });
          setNotice('Thanks. The safety team will review this profile.');
        }}
      />
    </>
  );
}

function TabButton({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [styles.tabButton, active && styles.tabButtonActive, pressed && { opacity: 0.85 }]}>
      <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  headerBand: { backgroundColor: colors.low, borderBottomWidth: 2, borderBottomColor: colors.ink },
  headerInner: {
    width: '100%',
    maxWidth: maxWidth + 32,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    gap: 12,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.sm,
  },
  tabButtonActive: { backgroundColor: colors.lime },
  tabText: { fontFamily: fonts.bold, fontSize: 13.5, lineHeight: 18, color: colors.ink },
  tabTextActive: { color: colors.onLime },
  safetyStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.blush,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.sm,
    padding: 10,
  },
  safetyText: { flex: 1, fontFamily: fonts.semibold, fontSize: 12, lineHeight: 17, color: colors.onBlush },
  requestCard: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.md,
    padding: 12,
    gap: 12,
    ...shadow,
  },
  threadCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.md,
    padding: 12,
    ...shadow,
  },
  personName: { fontFamily: fonts.bold, fontSize: 15.5, lineHeight: 20, color: colors.ink, flexShrink: 1 },
  meta: { fontFamily: fonts.mono, fontSize: 11, lineHeight: 15, color: colors.muted },
  flagButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: radius.xs,
  },
  requestHint: {
    backgroundColor: colors.low,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: radius.sm,
    padding: 10,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.ink,
  },
});
