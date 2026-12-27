import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { ReportDialog } from '@/components/ReportDialog';
import { Avatar, Badge, Banner, Body, Button, Card, Chip, Dialog, EmptyState, Field, Header, Icon, LoadingView, Page, Screen, Title } from '@/components/ui';
import {
  blockUser,
  getBalance,
  getPublicProfile,
  getSettings,
  getUserMoments,
  reportContent,
  sendGift,
  sendMessageRequest,
  unblockUser,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ageBandLabel, friendlyError, timeAgo } from '@/lib/format';
import { getSignedUrls } from '@/lib/media';
import type { AppSettings, FeedMoment, GiftType, PublicProfile } from '@/lib/types';
import { colors, fonts, GIFT_INFO, radius, shadow, shadowSm, space } from '@/theme';

const GIFT_TILES: { type: GiftType; bg: string; fg: string }[] = [
  { type: 'rose', bg: colors.blush, fg: colors.onBlush },
  { type: 'sunflower', bg: colors.lime, fg: colors.onLime },
  { type: 'bouquet', bg: colors.teal, fg: colors.onTeal },
];

export default function ProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { loading: authLoading, session, profile: me } = useAuth();
  const [person, setPerson] = useState<PublicProfile | null>(null);
  const [moments, setMoments] = useState<FeedMoment[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [balance, setBalance] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [blocked, setBlocked] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const [giftOpen, setGiftOpen] = useState(false);
  const [giftBusy, setGiftBusy] = useState<GiftType | ''>('');
  const [giftError, setGiftError] = useState('');
  const [giftNotice, setGiftNotice] = useState('');

  const [msgOpen, setMsgOpen] = useState(false);
  const [msgText, setMsgText] = useState('');
  const [msgBusy, setMsgBusy] = useState(false);
  const [msgError, setMsgError] = useState('');

  const userId = session?.user.id ?? '';
  const targetId = String(id ?? '');

  const load = useCallback(async () => {
    if (!userId || !targetId) return;
    setError('');
    try {
      const [nextPerson, nextMoments, nextSettings, nextBalance] = await Promise.all([
        getPublicProfile(targetId),
        getUserMoments(targetId),
        getSettings(),
        getBalance(userId),
      ]);
      setPerson(nextPerson);
      setMoments(nextMoments);
      setSettings(nextSettings);
      setBalance(nextBalance);
      setUrls(
        await getSignedUrls([
          nextPerson?.avatar_path,
          ...nextMoments.map((m) => m.media_path),
        ]),
      );
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }, [targetId, userId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (authLoading) return <LoadingView />;
  if (!session) return <Redirect href="/welcome" />;
  if (targetId === userId) return <Redirect href="/main" />;

  async function handleGift(type: GiftType) {
    setGiftError('');
    setGiftNotice('');
    setGiftBusy(type);
    try {
      const result = await sendGift(targetId, type);
      const next = Math.max(0, balance - result.points_spent);
      setBalance(next);
      setNotice(`${GIFT_INFO[type].name} sent to ${person?.display_name ?? 'them'}.`);
      setGiftNotice(`Sent ${GIFT_INFO[type].name} (-${result.points_spent} pts). Remaining balance: ${next} PTS.`);
    } catch (err) {
      setGiftError(friendlyError(err));
    } finally {
      setGiftBusy('');
    }
  }

  async function handleMessage() {
    const content = msgText.trim();
    if (!content) {
      setMsgError('Write a message first.');
      return;
    }
    setMsgBusy(true);
    setMsgError('');
    try {
      const result = await sendMessageRequest(targetId, content);
      setMsgOpen(false);
      setMsgText('');
      router.push(`/chat/${result.request_id}`);
    } catch (err) {
      setMsgError(friendlyError(err));
    } finally {
      setMsgBusy(false);
    }
  }

  async function handleBlock() {
    setBlocking(true);
    setError('');
    try {
      await blockUser(targetId);
      setBlocked(true);
      setConfirmBlock(false);
      setNotice(`You blocked @${person?.username ?? 'this user'}. They cannot message you or find you.`);
    } catch (err) {
      setError(friendlyError(err));
      setConfirmBlock(false);
    } finally {
      setBlocking(false);
    }
  }

  async function handleUnblock() {
    setError('');
    try {
      await unblockUser(targetId);
      setBlocked(false);
      setNotice('You unblocked this person.');
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  return (
    <Screen>
      <Header title="Profile" />
      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      ) : !person ? (
        <Page contentStyle={{ paddingTop: 24 }}>
          {error ? <Banner kind="error" message={error} /> : null}
          <EmptyState
            icon="person-outline"
            title="Profile not available"
            message="This person may have deleted their account or is not active."
            actionLabel="Go back"
            onAction={() => router.back()}
          />
        </Page>
      ) : (
        <Page contentStyle={{ paddingTop: 14, gap: space.lg }}>
          {error ? <Banner kind="error" message={error} /> : null}
          {notice ? <Banner kind="success" message={notice} /> : null}

          <View style={styles.identity}>
            <View style={{ borderRadius: 84, ...shadowSm }}>
              <Avatar uri={person.avatar_path ? urls[person.avatar_path] ?? null : null} name={person.display_name} size={84} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <Title size={24} style={{ lineHeight: 27 }} numberOfLines={2}>
                {person.display_name}
              </Title>
              <Text style={styles.monoMeta} numberOfLines={1}>
                @{person.username} · {ageBandLabel(person.age_band)}
              </Text>
              {person.bio ? (
                <Body style={{ fontSize: 14 }}>{person.bio}</Body>
              ) : null}
            </View>
          </View>

          {person.interests.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {person.interests.map((interest) => (
                <Chip key={interest} label={interest} selected={Boolean(me?.interests.includes(interest))} />
              ))}
            </View>
          ) : null}

          {blocked ? (
            <Card style={{ gap: space.md }}>
              <Body muted>You blocked this person. They cannot message you, send gifts, or find you in Discover.</Body>
              <Button title="Unblock" variant="ghost" small onPress={() => void handleUnblock()} />
            </Card>
          ) : (
            <View style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button
                  title="Send a gift"
                  icon="flower-outline"
                  style={{ flex: 1 }}
                  onPress={() => {
                    setGiftError('');
                    setGiftNotice('');
                    setGiftOpen(true);
                  }}
                />
                <Button
                  title="Message"
                  icon="chatbubble-outline"
                  variant="ghost"
                  style={{ flex: 1 }}
                  onPress={() => {
                    setMsgError('');
                    setMsgOpen(true);
                  }}
                />
              </View>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button title="Block" variant="ghost" small style={{ flex: 1 }} onPress={() => setConfirmBlock(true)} />
                <Button title="Report" variant="ghost" small style={{ flex: 1 }} onPress={() => setReportOpen(true)} />
              </View>
              <Body muted style={{ fontSize: 12, textAlign: 'center', lineHeight: 18 }}>
                Gifts use earned points only. A gift never means this person owes you a reply.
              </Body>
            </View>
          )}

          <View style={{ gap: 12, marginTop: 4 }}>
            <Title size={22}>Live moments</Title>
            {moments.length === 0 ? (
              <Body muted style={{ fontSize: 13.5 }}>No live moments right now.</Body>
            ) : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {moments.map((moment) => (
                  <View key={moment.id} style={{ width: '47.5%', flexGrow: 1, gap: 4 }}>
                    <View style={styles.momentThumb}>
                      {moment.media_type === 'video' ? (
                        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: colors.teal }}>
                          <Icon name="videocam-outline" size={24} color={colors.onTeal} />
                          <Text style={{ fontFamily: fonts.monoBold, fontSize: 9.5, color: colors.onTeal }}>VIDEO · 10s</Text>
                        </View>
                      ) : urls[moment.media_path] ? (
                        <Image source={{ uri: urls[moment.media_path] }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                      ) : (
                        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                          <Icon name="image-outline" size={24} color={colors.muted} />
                        </View>
                      )}
                    </View>
                    <Text style={styles.monoMeta}>{timeAgo(moment.created_at)}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        </Page>
      )}

      {/* Gift picker */}
      <Dialog visible={giftOpen} onClose={() => setGiftOpen(false)}>
        <View style={{ gap: 2, borderBottomWidth: 2, borderBottomColor: colors.ink, paddingBottom: 10 }}>
          <Title size={24}>Send virtual gift</Title>
          <Body muted>
            To {person?.display_name ?? 'them'} · Balance: {balance} PTS
          </Body>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {GIFT_TILES.map((tile) => {
            const cost = settings?.gift_costs[tile.type] ?? 0;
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
                    <Icon name="flower-outline" size={18} color={tile.fg} />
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
        <Button title="Close" variant="ghost" onPress={() => setGiftOpen(false)} disabled={Boolean(giftBusy)} />
      </Dialog>

      {/* First message */}
      <Dialog visible={msgOpen} onClose={() => setMsgOpen(false)}>
        <Title size={24}>Message {person?.display_name ?? ''}</Title>
        <Body muted style={{ fontSize: 13.5 }}>
          LOOMA sends a message request first unless @{person?.username ?? 'they'} allows direct messages. Messages
          stay inside your age group.
        </Body>
        <Field
          label="Your message"
          value={msgText}
          onChangeText={setMsgText}
          placeholder="Say hello…"
          multiline
          maxLength={500}
          hint={`${msgText.length}/500`}
        />
        {msgError ? <Banner kind="error" message={msgError} /> : null}
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button title="Cancel" variant="ghost" style={{ flex: 1 }} onPress={() => setMsgOpen(false)} disabled={msgBusy} />
          <Button title="Send Request" style={{ flex: 1 }} loading={msgBusy} onPress={() => void handleMessage()} />
        </View>
      </Dialog>

      {/* Block confirm */}
      <Dialog visible={confirmBlock} onClose={() => setConfirmBlock(false)}>
        <Title size={24}>Block @{person?.username ?? 'this user'}?</Title>
        <Body muted>
          They cannot message you, send gifts, or see you in Discover. They disappear from your feed and chats.
        </Body>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button title="Cancel" variant="ghost" style={{ flex: 1 }} onPress={() => setConfirmBlock(false)} disabled={blocking} />
          <Button title="Block" variant="danger" style={{ flex: 1 }} loading={blocking} onPress={() => void handleBlock()} />
        </View>
      </Dialog>

      <ReportDialog
        visible={reportOpen}
        title={`Report @${person?.username ?? 'user'}`}
        onClose={() => setReportOpen(false)}
        onSubmit={async (reason, details) => {
          await reportContent({ targetType: 'user', targetId, reason, details });
          setNotice('Thanks. The safety team will review this profile.');
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  monoMeta: { fontFamily: fonts.mono, fontSize: 11.5, lineHeight: 16, color: colors.muted },
  momentThumb: {
    aspectRatio: 4 / 5,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.ink,
    overflow: 'hidden',
    backgroundColor: colors.mid,
    ...shadow,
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
