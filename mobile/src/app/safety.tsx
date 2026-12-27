import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';

import { Avatar, Banner, Body, Button, Card, Dialog, Header, Icon, LoadingView, Page, Screen, Title, type IconName } from '@/components/ui';
import { deleteAccount, getBlockedIds, getProfilesByIds, unblockUser } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/format';
import { getSignedUrls } from '@/lib/media';
import type { PublicProfile } from '@/lib/types';
import { colors, fonts, radius, shadow, space } from '@/theme';

const RULES = [
  'Be kind. No harassment, bullying, threats, or hate.',
  'No sexual content, grooming, or asking minors for private contact.',
  'No spam, scams, ads, or links in moments and messages.',
  'Never share someone else’s private details, school, or address.',
  'No impersonation. Use your own photos and your own name.',
  'A gift never means someone owes you a reply or anything else.',
  'You must be 13 or older. Teen and adult spaces stay separate.',
];

const PRIVACY_POINTS = [
  'We store your email for sign-in and your age range, not your birth date.',
  'We never show your exact location, school, or phone number.',
  'Your discovery preference is private and never shown on your profile.',
  'You choose who can message you: everyone in your age group, requests only, or no one.',
  'Moments and media live in private storage. Links expire after one hour.',
];

export default function SafetyScreen() {
  const { loading: authLoading, session, signOut } = useAuth();
  const [blocked, setBlocked] = useState<PublicProfile[]>([]);
  const [avatars, setAvatars] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadBlocked = useCallback(async () => {
    if (!session) return;
    try {
      const ids = await getBlockedIds();
      const map = await getProfilesByIds(ids);
      const list = ids.map((id) => map[id]).filter((item): item is PublicProfile => Boolean(item));
      setBlocked(list);
      setAvatars(await getSignedUrls(list.map((p) => p.avatar_path)));
    } catch (err) {
      setError(friendlyError(err));
    }
  }, [session]);

  useEffect(() => {
    void loadBlocked();
  }, [loadBlocked]);

  if (authLoading) return <LoadingView />;
  if (!session) return <Redirect href="/welcome" />;

  async function handleUnblock(id: string) {
    setError('');
    try {
      await unblockUser(id);
      await loadBlocked();
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function handleDelete() {
    setDeleting(true);
    setError('');
    try {
      await deleteAccount();
      setConfirmDelete(false);
      router.replace('/welcome');
    } catch (err) {
      setError(friendlyError(err));
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Screen>
      <Header title="Safety centre" />
      <Page contentStyle={{ paddingTop: 16, gap: space.lg }}>
        {error ? <Banner kind="error" message={error} /> : null}

        <View style={{ gap: 6 }}>
          <Title size={30}>Your safety comes first</Title>
          <Body muted>Clear rules, simple controls, and real people who review reports.</Body>
        </View>

        <SectionCard icon="shield-checkmark-outline" title="Community guidelines">
          {RULES.map((rule) => (
            <Bullet key={rule} text={rule} />
          ))}
        </SectionCard>

        <SectionCard icon="lock-closed-outline" title="Privacy and terms">
          {PRIVACY_POINTS.map((point) => (
            <Bullet key={point} text={point} />
          ))}
          <Body muted style={{ fontSize: 12.5, lineHeight: 18 }}>
            By using LOOMA you agree to these rules and the privacy practices above. Breaking the rules can lead to content
            removal or account suspension.
          </Body>
        </SectionCard>

        <SectionCard icon="ban-outline" title="Blocked users">
          {blocked.length === 0 ? (
            <Body muted style={{ fontSize: 13.5, lineHeight: 20 }}>
              You have not blocked anyone. Block someone from their profile to stop messages, gifts, and discovery.
            </Body>
          ) : (
            blocked.map((person) => (
              <View key={person.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Avatar uri={person.avatar_path ? avatars[person.avatar_path] ?? null : null} name={person.display_name} size={40} />
                <View style={{ flex: 1, gap: 1 }}>
                  <Text style={{ fontFamily: fonts.bold, color: colors.ink, fontSize: 14.5 }}>{person.display_name}</Text>
                  <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.muted }}>@{person.username}</Text>
                </View>
                <Button title="Unblock" variant="ghost" small onPress={() => void handleUnblock(person.user_id)} />
              </View>
            ))
          )}
        </SectionCard>

        <SectionCard icon="flag-outline" title="Report a problem">
          <Body muted style={{ fontSize: 13.5, lineHeight: 20 }}>
            Report a moment, profile, or message with the Report button on it. Report a wrong points charge from your
            wallet history. For anything else, contact the safety team.
          </Body>
          <Button
            title="Contact safety team"
            icon="mail-outline"
            variant="ghost"
            small
            onPress={() => void Linking.openURL('mailto:safety@looma.app?subject=LOOMA%20safety%20report')}
            style={{ alignSelf: 'flex-start' }}
          />
        </SectionCard>

        <View style={[styles.dangerCard]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name="warning-outline" size={20} color={colors.danger} />
            <Title size={22} style={{ color: colors.danger, flex: 1 }}>
              Delete your account
            </Title>
          </View>
          <Body muted style={{ fontSize: 13.5, lineHeight: 20 }}>
            This removes your profile, moments, photos, messages, gifts, and points history from LOOMA. This action cannot
            be undone. You can also ask for deletion by email at safety@looma.app.
          </Body>
          <Button title="Delete my account" variant="danger" small onPress={() => setConfirmDelete(true)} style={{ alignSelf: 'flex-start' }} />
        </View>
      </Page>

      <Dialog visible={confirmDelete} onClose={() => setConfirmDelete(false)}>
        <Title size={24}>Delete your account?</Title>
        <Body muted>
          Your profile, moments, photos, messages, gifts, and points are removed right away. This cannot be undone.
        </Body>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button title="Keep my account" variant="ghost" style={{ flex: 1 }} onPress={() => setConfirmDelete(false)} disabled={deleting} />
          <Button title="Delete forever" variant="danger" style={{ flex: 1 }} loading={deleting} onPress={() => void handleDelete()} />
        </View>
        <Pressable accessibilityRole="button" onPress={() => void signOut().then(() => router.replace('/welcome'))} hitSlop={8}>
          <Text style={{ textAlign: 'center', fontFamily: fonts.semibold, color: colors.muted, fontSize: 13 }}>Just sign out instead</Text>
        </Pressable>
      </Dialog>
    </Screen>
  );
}

function SectionCard({ icon, title, children }: { icon: IconName; title: string; children: React.ReactNode }) {
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={styles.sectionIcon}>
          <Icon name={icon} size={16} color={colors.ink} />
        </View>
        <Text style={{ fontFamily: fonts.bold, fontSize: 16, lineHeight: 22, color: colors.ink }}>{title}</Text>
      </View>
      {children}
    </Card>
  );
}

function Bullet({ text }: { text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <View style={{ width: 6, height: 6, backgroundColor: colors.primary, marginTop: 7 }} />
      <Text style={{ flex: 1, fontFamily: fonts.body, color: colors.ink, fontSize: 13.5, lineHeight: 20 }}>{text}</Text>
    </View>
  );
}

const styles = {
  sectionIcon: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    backgroundColor: colors.lime,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  dangerCard: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.danger,
    borderRadius: radius.md,
    padding: 16,
    gap: 10,
    ...shadow,
  },
};
