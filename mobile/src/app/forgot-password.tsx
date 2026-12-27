import { useState } from 'react';
import { View } from 'react-native';

import { Banner, Body, Button, Field, Header, Page, Screen, Title } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/format';
import { space } from '@/theme';

export default function ForgotPasswordScreen() {
  const { resetPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function submit() {
    if (!email.trim()) return setError('Enter your email address.');
    setLoading(true);
    setError('');
    try {
      await resetPassword(email);
      setSent(true);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen>
      <Header title="Reset password" />
      <Page contentStyle={{ paddingTop: 24, gap: space.lg }}>
        <View style={{ gap: 6 }}>
          <Title size={34}>Forgot password?</Title>
          <Body muted>Enter your email. If an account matches, we send a reset link.</Body>
        </View>
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="you@example.com"
          onSubmitEditing={() => void submit()}
        />
        {sent ? <Banner kind="success" message="Check your inbox for the reset link. It can take a minute to arrive." /> : null}
        {error ? <Banner kind="error" message={error} /> : null}
        <Button title="Send reset link" onPress={() => void submit()} loading={loading} disabled={sent} />
      </Page>
    </Screen>
  );
}
