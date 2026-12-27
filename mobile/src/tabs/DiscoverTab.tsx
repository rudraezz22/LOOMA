import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Avatar, Badge, Banner, Body, Button, Chip, EmptyState, Icon, Kicker, Page, Title } from '@/components/ui';
import { getDiscover, getFeed, getReactions, type ReactionState } from '@/lib/api';
import { friendlyError, timeLeft } from '@/lib/format';
import { getSignedUrls } from '@/lib/media';
import { INTEREST_OPTIONS, type DiscoverProfile, type FeedMoment, type ReactionType } from '@/lib/types';
import { colors, fonts, maxWidth, radius, shadow, space } from '@/theme';

const CHIP_INTERESTS = ['Music', 'Photography', 'Art', 'Gaming', 'Food', 'Travel', 'Books', 'Film'];

export function DiscoverTab({ userId, onOpenProfile }: { userId: string; onOpenProfile: (id: string) => void }) {
  const [people, setPeople] = useState<DiscoverProfile[]>([]);
  const [moments, setMoments] = useState<FeedMoment[]>([]);
  const [reactions, setReactions] = useState<ReactionState>({ counts: {}, mine: {} });
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState('All Topics');

  const load = useCallback(async () => {
    setError('');
    try {
      const [nextPeople, nextMoments] = await Promise.all([getDiscover(30), getFeed(14).catch(() => [] as FeedMoment[])]);
      setPeople(nextPeople);
      setMoments(nextMoments);
      const [nextReactions, signed] = await Promise.all([
        nextMoments.length > 0 ? getReactions(nextMoments.map((m) => m.id), userId) : Promise.resolve({ counts: {}, mine: {} }),
        getSignedUrls([
          ...nextPeople.map((p) => p.avatar_path).filter((p): p is string => Boolean(p)),
          ...nextMoments.map((m) => m.media_path),
        ]),
      ]);
      setReactions(nextReactions);
      setUrls(signed);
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

  const reactionTotal = useCallback(
    (moment: FeedMoment) => {
      const counts = reactions.counts[moment.id];
      if (!counts) return 0;
      return (counts.heart ?? 0) + (counts.fire ?? 0) + (counts.wow ?? 0) + (counts.laugh ?? 0);
    },
    [reactions.counts],
  );

  const trending = useMemo(
    () => [...moments].sort((a, b) => reactionTotal(b) - reactionTotal(a)).slice(0, 4),
    [moments, reactionTotal],
  );

  const filteredPeople = useMemo(() => {
    const q = query.trim().toLowerCase();
    return people.filter((person) => {
      if (topic !== 'All Topics' && !person.interests.some((item) => item.toLowerCase() === topic.toLowerCase())) {
        return false;
      }
      if (!q) return true;
      return (
        person.display_name.toLowerCase().includes(q) ||
        person.username.toLowerCase().includes(q) ||
        person.bio.toLowerCase().includes(q) ||
        person.interests.some((item) => item.toLowerCase().includes(q))
      );
    });
  }, [people, query, topic]);

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  return (
    <>
      <View style={styles.headerBand}>
        <View style={styles.headerInner}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Title size={32}>Discover</Title>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/edit-profile')}
              style={({ pressed }) => [styles.prefPill, pressed && { opacity: 0.8 }]}>
              <Icon name="options-outline" size={14} color={colors.ink} />
              <Text style={styles.prefText}>Preferences</Text>
            </Pressable>
          </View>

          <View style={styles.searchBox}>
            <Icon name="search-outline" size={17} color={colors.muted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search moments, people, or topics"
              placeholderTextColor={colors.muted}
              selectionColor={colors.primary}
              autoCapitalize="none"
              returnKeyType="search"
              style={styles.searchInput}
            />
            {query.length > 0 ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8} onPress={() => setQuery('')}>
                <Icon name="close-circle" size={17} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 2, paddingBottom: 2 }}>
            <Chip label="All Topics" selected={topic === 'All Topics'} onPress={() => setTopic('All Topics')} />
            {CHIP_INTERESTS.map((item) => (
              <Chip key={item} label={item} selected={topic === item} onPress={() => setTopic(item)} />
            ))}
            {INTEREST_OPTIONS.filter((item) => !CHIP_INTERESTS.includes(item)).map((item) => (
              <Chip key={item} label={item} selected={topic === item} onPress={() => setTopic(item)} />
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

        {trending.length > 0 ? (
          <View style={{ gap: 12, marginBottom: 24 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 }}>
              <Title size={22} style={{ flex: 1 }}>
                Trending moments
              </Title>
              <Kicker>Engagement ranked</Kicker>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              {trending.map((moment, index) => {
                const total = reactionTotal(moment);
                return (
                  <Pressable
                    key={moment.id}
                    accessibilityRole="button"
                    onPress={() => onOpenProfile(moment.author_id)}
                    style={({ pressed }) => [styles.trendCard, pressed && { opacity: 0.9 }]}>
                    <View style={styles.trendMediaWrap}>
                      {urls[moment.media_path] ? (
                        <Image source={{ uri: urls[moment.media_path] }} style={styles.trendMedia} resizeMode="cover" />
                      ) : (
                        <View style={[styles.trendMedia, { alignItems: 'center', justifyContent: 'center' }]}>
                          <Icon name="image-outline" size={24} color={colors.muted} />
                        </View>
                      )}
                      <View style={{ position: 'absolute', top: 6, left: 6 }}>
                        <Badge
                          label={index === 0 && total > 0 ? 'Hot' : timeLeft(moment.expires_at)}
                          tone={index === 0 && total > 0 ? 'coral' : 'lime'}
                        />
                      </View>
                    </View>
                    <View style={{ padding: 8, gap: 4, flex: 1, justifyContent: 'space-between' }}>
                      <Text style={styles.trendCaption} numberOfLines={2}>
                        {moment.caption || 'Untitled moment'}
                      </Text>
                      <Text style={styles.trendMeta} numberOfLines={1}>
                        @{moment.username} · {total} {total === 1 ? 'reaction' : 'reactions'}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        <View style={styles.peopleBand}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Title size={22} style={{ flex: 1 }}>
              People to discover
            </Title>
            <Badge label="Age-safe" tone="neutral" />
          </View>

          {filteredPeople.length === 0 ? (
            <EmptyState
              icon="compass-outline"
              title={people.length === 0 ? 'No new people right now' : 'No one matches'}
              message={
                people.length === 0
                  ? 'More people show up here as they join LOOMA and pick their interests.'
                  : 'Try a different topic or search word.'
              }
            />
          ) : (
            <View style={{ gap: 12 }}>
              {filteredPeople.map((person) => (
                <Pressable
                  key={person.user_id}
                  accessibilityRole="button"
                  onPress={() => onOpenProfile(person.user_id)}
                  style={({ pressed }) => [styles.personCard, pressed && { opacity: 0.9 }]}>
                  <Avatar uri={person.avatar_path ? urls[person.avatar_path] ?? null : null} name={person.display_name} size={46} />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Text style={styles.personName} numberOfLines={1}>
                        {person.display_name}
                      </Text>
                      {person.shared_interests > 0 ? <Badge label={`${person.shared_interests} Shared`} tone="lime" /> : null}
                    </View>
                    <Body muted style={{ fontSize: 12.5, lineHeight: 17 }} numberOfLines={1}>
                      {person.bio || `@${person.username}`}
                    </Body>
                    {person.interests.length > 0 ? (
                      <Text style={styles.personInterests} numberOfLines={1}>
                        {person.interests.slice(0, 3).join(' · ')}
                      </Text>
                    ) : null}
                  </View>
                  <View style={styles.messageTag}>
                    <Text style={styles.messageTagText}>Message</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          )}

          <Text style={styles.bandNote}>Recommendations respect your private discovery preference and age-separated safety rules.</Text>
        </View>
      </Page>
    </>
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
  prefPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  prefText: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, color: colors.ink },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    height: 42,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.ink,
    paddingVertical: 0,
    outlineStyle: 'none',
  } as object,
  trendCard: {
    width: '47.5%',
    flexGrow: 1,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.md,
    overflow: 'hidden',
    ...shadow,
  },
  trendMediaWrap: { borderBottomWidth: 2, borderBottomColor: colors.ink, backgroundColor: colors.mid },
  trendMedia: { width: '100%', aspectRatio: 1.2, backgroundColor: colors.mid },
  trendCaption: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.ink },
  trendMeta: { fontFamily: fonts.mono, fontSize: 10.5, lineHeight: 14, color: colors.muted },
  peopleBand: {
    backgroundColor: colors.teal,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.md,
    padding: 12,
    gap: 12,
    ...shadow,
  },
  personCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.md,
    padding: 10,
    ...shadow,
  },
  personName: { fontFamily: fonts.bold, fontSize: 15.5, lineHeight: 20, color: colors.ink, flexShrink: 1 },
  personInterests: { fontFamily: fonts.mono, fontSize: 10.5, lineHeight: 14, color: colors.muted },
  messageTag: {
    backgroundColor: colors.low,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  messageTagText: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, color: colors.ink },
  bandNote: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 17, color: colors.onTeal },
});
