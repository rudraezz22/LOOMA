import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, Text, View } from 'react-native';

import { Banner, Body, Button, Field, Header, Page, Screen, Title } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/format';
import { colors, fonts, space } from '@/theme';

export default function SignInScreen() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit() {
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await signIn(email, password);
      router.replace('/');
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen>
      <Header title="Sign in" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Page contentStyle={{ paddingTop: 24, gap: space.lg }}>
          <View style={{ gap: 6 }}>
            <Title size={34}>Welcome back</Title>
            <Body muted>Sign in to see today&apos;s moments.</Body>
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
            autoComplete="password"
            placeholder="Your password"
            onSubmitEditing={() => void submit()}
          />

          {error ? <Banner kind="error" message={error} /> : null}

          <Button title="Sign in" onPress={() => void submit()} loading={loading} />
          <Pressable accessibilityRole="button" onPress={() => router.push('/forgot-password')} hitSlop={8}>
            <Text style={styles.link}>Forgot password?</Text>
          </Pressable>

          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: space.sm }}>
            <Body muted>New to LOOMA?</Body>
            <Pressable accessibilityRole="button" onPress={() => router.replace('/sign-up')} hitSlop={8}>
              <Text style={[styles.link, { textDecorationLine: 'none' }]}>Create account</Text>
            </Pressable>
          </View>
        </Page>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = {
  link: { fontFamily: fonts.bold, fontSize: 13.5, color: colors.primary, textAlign: 'center' as const, textDecorationLine: 'underline' as const },
};
