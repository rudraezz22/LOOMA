import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';

import { ReportDialog } from '@/components/ReportDialog';
import { Avatar, Banner, Body, Button, Card, EmptyState, Header, Icon, LoadingView, Screen, Title } from '@/components/ui';
import {
  getMessages,
  getProfilesByIds,
  getRequestById,
  reportContent,
  respondToRequest,
  sendMessage,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { friendlyError, timeAgo } from '@/lib/format';
import { getSignedUrls } from '@/lib/media';
import type { Message, MessageRequest, PublicProfile } from '@/lib/types';
import { colors, fonts, maxWidth, radius, shadowSm, space } from '@/theme';

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { loading: authLoading, session } = useAuth();
  const userId = session?.user.id ?? '';
  const requestId = String(id ?? '');

  const [request, setRequest] = useState<MessageRequest | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [other, setOther] = useState<PublicProfile | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [responding, setResponding] = useState(false);
  const [reportMessage, setReportMessage] = useState<Message | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);

  const load = useCallback(async () => {
    if (!userId || !requestId) return;
    setError('');
    try {
      const [nextRequest, nextMessages] = await Promise.all([getRequestById(requestId), getMessages(requestId)]);
      setRequest(nextRequest);
      setMessages(nextMessages);
      if (nextRequest) {
        const otherId = nextRequest.sender_id === userId ? nextRequest.recipient_id : nextRequest.sender_id;
        const map = await getProfilesByIds([otherId]);
        setOther(map[otherId] ?? null);
        const urls = await getSignedUrls([map[otherId]?.avatar_path]);
        setAvatarUrl(map[otherId]?.avatar_path ? urls[map[otherId].avatar_path!] ?? null : null);
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }, [requestId, userId]);

  useFocusEffect(
    useCallback(() => {
      void load();
      const timer = setInterval(() => {
        if (!requestId) return;
        getMessages(requestId)
          .then((next) => setMessages((current) => (next.length !== current.length ? next : current)))
          .catch(() => undefined);
      }, 5000);
      return () => clearInterval(timer);
    }, [load, requestId]),
  );

  if (authLoading) return <LoadingView />;
  if (!session) return <Redirect href="/welcome" />;

  async function respond(accept: boolean) {
    setResponding(true);
    setError('');
    try {
      await respondToRequest(requestId, accept);
      await load();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setResponding(false);
    }
  }

  async function handleSend() {
    const content = draft.trim();
    if (!content) return;
    setSending(true);
    setError('');
    setNotice('');
    try {
      const result = await sendMessage(requestId, content);
      setDraft('');
      if (result.flagged) {
        setNotice('Your message was held for review because it includes a link or a blocked phrase.');
      } else {
        setMessages((current) => [
          ...current,
          {
            id: result.id,
            request_id: requestId,
            sender_id: userId,
            content,
            flagged: false,
            created_at: new Date().toISOString(),
          },
        ]);
      }
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSending(false);
    }
  }

  const isRecipient = request?.recipient_id === userId;
  const canSend = request?.status === 'accepted';

  return (
    <Screen>
      <Header
        title={other?.display_name ?? 'Chat'}
        onBack={() => router.replace('/main')}
        right={other ? <Avatar uri={avatarUrl} name={other.display_name} size={34} /> : undefined}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {loading ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={colors.primary} size="large" />
          </View>
        ) : !request ? (
          <View style={{ flex: 1, padding: space.lg }}>
            {error ? <Banner kind="error" message={error} /> : null}
            <EmptyState
              icon="chatbubbles-outline"
              title="Conversation not found"
              message="This conversation may have been removed."
              actionLabel="Back"
              onAction={() => router.replace('/main')}
            />
          </View>
        ) : (
          <>
            <ScrollView
              ref={scrollRef}
              style={{ flex: 1 }}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ padding: 16, gap: 10, width: '100%', maxWidth: maxWidth + 32, alignSelf: 'center' }}
              onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}>
              {other ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push(`/profile/${other.user_id}`)}
                  style={({ pressed }) => [styles.profileStrip, pressed && { opacity: 0.85 }]}>
                  <Avatar uri={avatarUrl} name={other.display_name} size={40} />
                  <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                    <Text style={{ fontFamily: fonts.bold, color: colors.ink, fontSize: 15, lineHeight: 19 }} numberOfLines={1}>
                      {other.display_name}
                    </Text>
                    <Text style={{ fontFamily: fonts.mono, color: colors.muted, fontSize: 11, lineHeight: 15 }} numberOfLines={1}>
                      @{other.username}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                    <Text style={{ color: colors.primary, fontFamily: fonts.bold, fontSize: 12.5 }}>Profile</Text>
                    <Icon name="chevron-forward" size={14} color={colors.primary} />
                  </View>
                </Pressable>
              ) : null}

              {request.status === 'pending' && isRecipient ? (
                <Card tone="blush" style={{ gap: space.md }}>
                  <View style={{ gap: 3 }}>
                    <Title size={22} style={{ color: colors.onBlush }}>
                      New message request
                    </Title>
                    <Text style={{ fontFamily: fonts.body, fontSize: 13.5, lineHeight: 20, color: colors.onBlush }}>
                      @{other?.username ?? 'someone'} wants to chat. Accept to reply. Decline to close this conversation.
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: space.sm }}>
                    <Button title="Decline" variant="ghost" small style={{ flex: 1 }} disabled={responding} onPress={() => void respond(false)} />
                    <Button title="Accept Request" variant="secondary" small style={{ flex: 1 }} loading={responding} onPress={() => void respond(true)} />
                  </View>
                </Card>
              ) : null}

              {request.status === 'pending' && !isRecipient ? (
                <Banner kind="info" message="Your message request is waiting for a reply. You can send more once they accept." />
              ) : null}

              {request.status === 'declined' ? (
                <Banner kind="info" message="This message request was declined. You cannot send more messages here." />
              ) : null}

              {error ? <Banner kind="error" message={error} /> : null}
              {notice ? <Banner kind="info" message={notice} /> : null}

              {messages.length === 0 ? (
                <Body muted style={{ textAlign: 'center', paddingVertical: 24 }}>
                  No messages to show yet.
                </Body>
              ) : (
                messages.map((message) => {
                  const mine = message.sender_id === userId;
                  return (
                    <View key={message.id} style={{ alignItems: mine ? 'flex-end' : 'flex-start', gap: 3 }}>
                      <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
                        <Text style={[styles.bubbleText, { color: mine ? colors.onLime : colors.ink }]}>{message.content}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text style={{ fontFamily: fonts.mono, fontSize: 10.5, color: colors.muted }}>{timeAgo(message.created_at)}</Text>
                        {!mine ? (
                          <Pressable accessibilityRole="button" hitSlop={6} onPress={() => setReportMessage(message)}>
                            <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: colors.muted }}>Report</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    </View>
                  );
                })
              )}
            </ScrollView>

            {canSend ? (
              <View style={{ borderTopWidth: 2, borderTopColor: colors.ink, backgroundColor: colors.low }}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'flex-end',
                    gap: 8,
                    paddingHorizontal: 16,
                    paddingVertical: 10,
                    width: '100%',
                    maxWidth: maxWidth + 32,
                    alignSelf: 'center',
                  }}>
                  <TextInput
                    value={draft}
                    onChangeText={setDraft}
                    placeholder="Write a message…"
                    placeholderTextColor={colors.muted}
                    selectionColor={colors.primary}
                    multiline
                    maxLength={500}
                    style={styles.composerInput}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Send message"
                    onPress={() => void handleSend()}
                    disabled={sending || !draft.trim()}
                    style={({ pressed }) => [
                      styles.sendButton,
                      pressed && { transform: [{ translateX: 2 }, { translateY: 2 }] },
                      (sending || !draft.trim()) && { opacity: 0.45 },
                    ]}>
                    {sending ? (
                      <ActivityIndicator color={colors.primaryInk} size="small" />
                    ) : (
                      <Icon name="arrow-up" size={20} color={colors.primaryInk} />
                    )}
                  </Pressable>
                </View>
              </View>
            ) : null}
          </>
        )}
      </KeyboardAvoidingView>

      <ReportDialog
        visible={Boolean(reportMessage)}
        title="Report this message"
        onClose={() => setReportMessage(null)}
        onSubmit={async (reason, details) => {
          if (!reportMessage) return;
          await reportContent({ targetType: 'message', targetId: reportMessage.id, reason, details });
          setNotice('Thanks. The safety team will review this message.');
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  profileStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.sm,
    marginBottom: 6,
  },
  bubble: {
    maxWidth: '82%',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  bubbleMine: { backgroundColor: colors.lime },
  bubbleTheirs: { backgroundColor: colors.surface },
  bubbleText: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21 },
  composerInput: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.ink,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
    color: colors.ink,
    maxHeight: 120,
  },
  sendButton: {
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
});
