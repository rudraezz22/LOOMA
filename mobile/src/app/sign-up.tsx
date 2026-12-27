import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, Text, View } from 'react-native';

import { Banner, Body, Button, Field, Header, Page, Screen, Title } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/format';
import { colors, fonts, space } from '@/theme';

export default function SignUpScreen() {
  const { signUp } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit() {
    setError('');
    if (!email.trim()) return setError('Enter your email address.');
    if (password.length < 6) return setError('Password must be at least 6 characters.');
    if (password !== confirm) return setError('The two passwords do not match.');
    setLoading(true);
    try {
      const result = await signUp(email, password);
      if (result.needsConfirmation) {
        setNotice('Check your inbox and open the confirmation link, then sign in.');
      } else {
        router.replace('/onboarding');
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen>
      <Header title="Create account" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Page contentStyle={{ paddingTop: 24, gap: space.lg }}>
          <View style={{ gap: 6 }}>
            <Title size={34}>Join LOOMA</Title>
            <Body muted>Use an email you check. We never ask for your phone number or exact location.</Body>
          </View>

          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            placeholder="you@example.com"
          />
          <Field
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
            placeholder="At least 6 characters"
            hint="Use 8 or more characters with a mix of letters and numbers."
          />
          <Field
            label="Confirm password"
            value={confirm}
            onChangeText={setConfirm}
            secureTextEntry
            placeholder="Type it again"
            onSubmitEditing={() => void submit()}
          />

          {notice ? <Banner kind="success" message={notice} /> : null}
          {error ? <Banner kind="error" message={error} /> : null}

          <Button title="Create account" onPress={() => void submit()} loading={loading} disabled={Boolean(notice)} />
          <Body muted style={{ fontSize: 12 }}>
            By joining, you agree to follow the LOOMA community rules. LOOMA is for people aged 13 and over.
          </Body>

          {notice ? (
            <Button title="Go to sign in" variant="ghost" onPress={() => router.replace('/sign-in')} />
          ) : (
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
              <Body muted>Already have an account?</Body>
              <Pressable accessibilityRole="button" onPress={() => router.replace('/sign-in')} hitSlop={8}>
                <Text style={styles.link}>Sign in</Text>
              </Pressable>
            </View>
          )}
        </Page>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = {
  link: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: colors.primary,
    textDecorationLine: 'underline' as const,
  },
};
