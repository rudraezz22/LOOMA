import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';

import { Avatar, Banner, Body, Button, Card, Chip, Field, Header, Icon, LoadingView, Page, Screen, Title } from '@/components/ui';
import { updateMyProfile } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/format';
import { useSignedUrl } from '@/lib/media';
import { INTEREST_OPTIONS, type MessagePermission } from '@/lib/types';
import { pickImage, uploadImage } from '@/lib/upload';
import { colors, fonts, radius, shadowSm, space } from '@/theme';

const PERMISSIONS: { value: MessagePermission; label: string; hint: string }[] = [
  { value: 'requests', label: 'Requests only', hint: 'People can ask to chat. You accept or decline each request.' },
  { value: 'everyone', label: 'Everyone in my age group', hint: 'People in your age group can message you right away.' },
  { value: 'nobody', label: 'No one', hint: 'Nobody can start a new conversation with you.' },
];

const PREFERENCES = [
  { value: 'boys', label: 'Boys' },
  { value: 'girls', label: 'Girls' },
  { value: 'everyone', label: 'Everyone' },
  { value: 'undisclosed', label: 'Prefer not to say' },
];

export default function EditProfileScreen() {
  const { loading: authLoading, session, profile, refreshProfile } = useAuth();
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [interests, setInterests] = useState<string[]>(profile?.interests ?? []);
  const [permission, setPermission] = useState<MessagePermission>(profile?.privacy_settings?.message_permission ?? 'requests');
  const [preference, setPreference] = useState<string>(profile?.discovery_preference ?? 'undisclosed');
  const [avatarPath, setAvatarPath] = useState<string | null>(null);
  const [localAvatar, setLocalAvatar] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const currentAvatar = useSignedUrl(localAvatar ? null : avatarPath ?? profile?.avatar_path ?? null);

  if (authLoading) return <LoadingView />;
  if (!session || !profile) return <Redirect href="/welcome" />;

  function toggleInterest(item: string) {
    setError('');
    setInterests((current) => {
      if (current.includes(item)) return current.filter((entry) => entry !== item);
      if (current.length >= 10) {
        setError('Choose up to 10 interests.');
        return current;
      }
      return [...current, item];
    });
  }

  async function changeAvatar() {
    setError('');
    try {
      const picked = await pickImage();
      if (!picked) return;
      setLocalAvatar(picked.uri);
      setUploadingAvatar(true);
      const path = await uploadImage(session!.user.id, picked, 'avatars');
      setAvatarPath(path);
    } catch (err) {
      setLocalAvatar(null);
      setError(friendlyError(err));
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function save() {
    if (displayName.trim().length < 2) return setError('Display name must be at least 2 characters.');
    setSaving(true);
    setError('');
    try {
      await updateMyProfile({
        displayName,
        bio,
        interests,
        messagePermission: permission,
        discoveryPreference: preference,
        avatarPath,
      });
      await refreshProfile();
      router.back();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <Header title="Edit profile" />
      <Page contentStyle={{ paddingTop: 20, gap: space.lg }}>
        <Title size={30}>Your profile</Title>

        <Card style={{ alignItems: 'center', gap: space.md, paddingVertical: 20 }}>
          <View style={{ borderRadius: 88, ...shadowSm }}>
            {localAvatar ? (
              <Image source={{ uri: localAvatar }} style={{ width: 88, height: 88, borderRadius: 88, borderWidth: 2, borderColor: colors.ink }} />
            ) : (
              <Avatar uri={currentAvatar} name={displayName || profile.display_name} size={88} />
            )}
          </View>
          <Button
            title={uploadingAvatar ? 'Uploading…' : 'Change photo'}
            icon="camera-outline"
            variant="ghost"
            small
            loading={uploadingAvatar}
            onPress={() => void changeAvatar()}
          />
        </Card>

        <Field label="Display name" value={displayName} onChangeText={setDisplayName} maxLength={40} />
        <Field
          label="Bio"
          value={bio}
          onChangeText={setBio}
          placeholder="A line or two about you"
          multiline
          maxLength={200}
          hint={`${bio.length}/200 · Never share your address, school, or phone number.`}
        />

        <View style={{ gap: 10 }}>
          <Text style={styles.sectionLabel}>Interests</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {INTEREST_OPTIONS.map((item) => (
              <Chip key={item} label={item} selected={interests.includes(item)} onPress={() => toggleInterest(item)} />
            ))}
          </View>
        </View>

        <View style={{ gap: 10 }}>
          <Text style={styles.sectionLabel}>Who can message me?</Text>
          {PERMISSIONS.map((option) => {
            const selected = permission === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => setPermission(option.value)}
                style={[styles.choice, selected && styles.choiceActive]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.choiceTitle, selected && { color: colors.onLime }]}>{option.label}</Text>
                  <Text style={{ fontFamily: fonts.body, fontSize: 12.5, color: selected ? colors.onLime : colors.muted, lineHeight: 18 }}>
                    {option.hint}
                  </Text>
                </View>
                <Icon name={selected ? 'radio-button-on' : 'radio-button-off'} size={22} color={colors.ink} />
              </Pressable>
            );
          })}
        </View>

        <View style={{ gap: 10 }}>
          <Text style={styles.sectionLabel}>Discovery preference (private)</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {PREFERENCES.map((option) => (
              <Chip key={option.value} label={option.label} selected={preference === option.value} onPress={() => setPreference(option.value)} />
            ))}
          </View>
          <Body muted style={{ fontSize: 12.5, lineHeight: 18 }}>
            This preference helps future discovery. It is never shown on your profile, and it does not change who can see
            your public moments.
          </Body>
        </View>

        {error ? <Banner kind="error" message={error} /> : null}

        <Button title="Save changes" onPress={() => void save()} loading={saving} />
      </Page>
    </Screen>
  );
}

const styles = {
  sectionLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.ink,
  },
  choice: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
    padding: 14,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
  },
  choiceActive: { backgroundColor: colors.lime, ...shadowSm },
  choiceTitle: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, color: colors.ink },
};
