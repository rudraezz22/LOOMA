import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Banner, Body, Button, Card, Chip, Field, Icon, LoadingView, Logo, Screen, Title } from '@/components/ui';
import { completeOnboarding } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/format';
import { INTEREST_OPTIONS } from '@/lib/types';
import { colors, fonts, radius, shadow, shadowSm, space } from '@/theme';

const PREFERENCE_OPTIONS = [
  { value: 'boys', label: 'Boys' },
  { value: 'girls', label: 'Girls' },
  { value: 'everyone', label: 'Everyone' },
  { value: 'undisclosed', label: 'Prefer not to say' },
];

const AGE_OPTIONS = [
  { value: 'teen' as const, label: '13–17', hint: 'Teen spaces only. You only meet other teens.' },
  { value: 'adult' as const, label: '18 or older', hint: 'Adult spaces only. You only meet other adults.' },
];

export default function OnboardingScreen() {
  const { loading: authLoading, session, profile, refreshProfile } = useAuth();
  const [step, setStep] = useState(0);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [ageBand, setAgeBand] = useState<'teen' | 'adult' | ''>('');
  const [preference, setPreference] = useState('undisclosed');
  const [interests, setInterests] = useState<string[]>([]);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  if (authLoading) return <LoadingView />;
  if (!session) return <Redirect href="/welcome" />;
  if (profile?.onboarded_at) return <Redirect href="/main" />;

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

  function next() {
    setError('');
    if (step === 0) {
      if (displayName.trim().length < 2) return setError('Display name must be at least 2 characters.');
      if (!/^[a-z0-9_]{3,20}$/.test(username)) {
        return setError('Username must be 3–20 characters: lowercase letters, numbers, or underscores.');
      }
      setStep(1);
      return;
    }
    if (step === 1) {
      if (!ageBand) return setError('Choose your age range to continue.');
      setStep(2);
    }
  }

  async function finish() {
    setError('');
    if (!ageBand) return setError('Choose your age range to continue.');
    if (!agreed) return setError('Agree to the community rules to finish.');
    setSaving(true);
    try {
      await completeOnboarding({
        displayName,
        username,
        ageBand,
        discoveryPreference: preference,
        interests,
      });
      await refreshProfile();
      router.replace('/main');
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.topBar}>
          <Logo size={22} tag />
          <Text style={styles.stepLabel}>Step {step + 1} of 3</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {[0, 1, 2].map((index) => (
            <View key={index} style={[styles.progressSegment, index <= step && styles.progressSegmentActive]} />
          ))}
        </View>

        {step === 0 ? (
          <View style={{ gap: space.lg }}>
            <View style={{ gap: 6 }}>
              <Title size={34}>Make it yours</Title>
              <Body muted>This is how other people see you. You can change it later in your profile.</Body>
            </View>
            <Field
              label="Display name"
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="A name your friends would know"
              maxLength={40}
              autoFocus
            />
            <Field
              label="Username"
              value={username}
              onChangeText={(text) => setUsername(text.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
              placeholder="yourname"
              autoCapitalize="none"
              maxLength={20}
              hint="3–20 lowercase letters, numbers, or underscores. Shown as @username."
            />
          </View>
        ) : null}

        {step === 1 ? (
          <View style={{ gap: space.lg }}>
            <View style={{ gap: 6 }}>
              <Title size={34}>Your age range</Title>
              <Body muted>
                LOOMA keeps age groups separate. Teen and adult accounts never see each other in discovery, messages, or
                gifts. We store only your age range, not your birth date.
              </Body>
            </View>
            <View style={{ gap: 10 }}>
              {AGE_OPTIONS.map((option) => {
                const selected = ageBand === option.value;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    onPress={() => setAgeBand(option.value)}
                    style={[styles.choice, selected && styles.choiceActive]}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.choiceTitle, selected && { color: colors.onLime }]}>{option.label}</Text>
                      <Text style={{ fontFamily: fonts.body, fontSize: 12.5, lineHeight: 17, color: selected ? colors.onLime : colors.muted }}>
                        {option.hint}
                      </Text>
                    </View>
                    <Icon
                      name={selected ? 'radio-button-on' : 'radio-button-off'}
                      size={22}
                      color={colors.ink}
                    />
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.sectionLabel}>Who would you like to discover?</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {PREFERENCE_OPTIONS.map((option) => (
                <Chip
                  key={option.value}
                  label={option.label}
                  selected={preference === option.value}
                  onPress={() => setPreference(option.value)}
                />
              ))}
            </View>
            <View style={styles.note}>
              <Icon name="lock-closed-outline" size={16} color={colors.onBlush} />
              <Text style={styles.noteText}>
                This is a private discovery preference, not a public label. LOOMA never shows it on your profile, and you
                can change it at any time.
              </Text>
            </View>
          </View>
        ) : null}

        {step === 2 ? (
          <View style={{ gap: space.lg }}>
            <View style={{ gap: 6 }}>
              <Title size={34}>Pick your interests</Title>
              <Body muted>We use these to suggest people who enjoy the same things. Choose up to 10.</Body>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {INTEREST_OPTIONS.map((item) => (
                <Chip key={item} label={item} selected={interests.includes(item)} onPress={() => toggleInterest(item)} />
              ))}
            </View>

            <Card style={{ gap: space.md }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 16, lineHeight: 22, color: colors.ink }}>The LOOMA rules</Text>
              <Body muted style={{ fontSize: 14, lineHeight: 21 }}>
                Be kind and be yourself. No harassment, hate, threats, or sexual content. No spam, scams, or sharing
                someone&apos;s private details. Never ask minors for private contact. A gift never means someone owes you
                a reply.
              </Body>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: agreed }}
                onPress={() => setAgreed(!agreed)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={[styles.checkbox, agreed && styles.checkboxActive]}>
                  {agreed ? <Icon name="checkmark" size={16} color={colors.onLime} /> : null}
                </View>
                <Text style={{ flex: 1, fontFamily: fonts.semibold, color: colors.ink, fontSize: 14 }}>
                  I agree to the community rules
                </Text>
              </Pressable>
            </Card>
          </View>
        ) : null}

        {error ? <Banner kind="error" message={error} /> : null}

        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
          <Button
            title={step === 0 ? 'Cancel' : 'Back'}
            variant="ghost"
            onPress={() => {
              if (step === 0) router.replace('/welcome');
              else setStep(step - 1);
            }}
            style={{ flex: 1 }}
            disabled={saving}
          />
          {step < 2 ? (
            <Button title="Continue" onPress={next} style={{ flex: 2 }} />
          ) : (
            <Button title="Enter LOOMA" onPress={() => void finish()} loading={saving} style={{ flex: 2 }} />
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 18, width: '100%', maxWidth: 560, alignSelf: 'center', paddingTop: 18, paddingBottom: 56 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepLabel: { fontFamily: fonts.monoBold, fontSize: 11.5, lineHeight: 15, color: colors.muted, letterSpacing: 0.4 },
  progressSegment: {
    flex: 1,
    height: 10,
    borderRadius: radius.xs,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
  },
  progressSegmentActive: { backgroundColor: colors.lime },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: 14,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
  },
  choiceActive: { backgroundColor: colors.lime, ...shadowSm },
  choiceTitle: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 21, color: colors.ink },
  sectionLabel: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 18, color: colors.ink, marginTop: 4 },
  note: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: colors.blush,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.sm,
    padding: 11,
  },
  noteText: { color: colors.onBlush, fontFamily: fonts.semibold, fontSize: 12, lineHeight: 17, flex: 1 },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: radius.xs,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  checkboxActive: { backgroundColor: colors.lime },
});
