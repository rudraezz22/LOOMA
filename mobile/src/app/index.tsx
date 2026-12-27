import { Redirect } from 'expo-router';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Body, Button, Card, Heading, LoadingView, Logo, Screen, Title } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { isSupabaseConfigured } from '@/lib/supabase';
import { colors, fonts, radius, space } from '@/theme';

export default function Index() {
  const { loading, session, profile, profileLoading } = useAuth();

  if (!isSupabaseConfigured) return <SetupScreen />;
  if (loading || (session && profileLoading && !profile)) return <LoadingView label="Opening LOOMA…" />;
  if (!session) return <Redirect href="/welcome" />;
  if (!profile?.onboarded_at) return <Redirect href="/onboarding" />;
  return <Redirect href="/main" />;
}

function SetupScreen() {
  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.wrap}>
        <Logo size={34} />
        <Title>Connect LOOMA to Supabase</Title>
        <Body muted>
          LOOMA stores accounts, moments, points, and messages in Supabase. This copy has no backend keys yet, so
          every screen that needs data stays locked until the setup is done.
        </Body>

        <Card style={{ gap: space.md }}>
          <Heading>1. Create the project</Heading>
          <Body muted>Create a free Supabase project at supabase.com/dashboard and choose a region near your users.</Body>
          <Button title="Open Supabase dashboard" variant="secondary" onPress={() => void Linking.openURL('https://supabase.com/dashboard')} />
        </Card>

        <Card style={{ gap: space.md }}>
          <Heading>2. Run the database migration</Heading>
          <Body muted>
            Open the Supabase SQL Editor and run the full contents of supabase/migrations/20261226000001_looma_schema.sql.
            It creates every table, the points ledger, storage bucket, policies, and server functions.
          </Body>
        </Card>

        <Card style={{ gap: space.md }}>
          <Heading>3. Enable email sign-in</Heading>
          <Body muted>
            In Authentication → Providers, keep Email on. For quick local testing, turn Confirm email off. Then add your
            redirect URL (looma://) under Authentication → URL Configuration.
          </Body>
        </Card>

        <Card style={{ gap: space.md }}>
          <Heading>4. Add the two public keys</Heading>
          <Body muted>
            Copy mobile/.env.example to mobile/.env and fill these values from Project Settings → API:
          </Body>
          <View style={styles.code}>
            <Text style={styles.codeText}>EXPO_PUBLIC_SUPABASE_URL=...</Text>
            <Text style={styles.codeText}>EXPO_PUBLIC_SUPABASE_ANON_KEY=...</Text>
          </View>
          <Body muted>
            Use only the anon/publishable key here. Never put the service_role key in the app. Then restart the dev server.
          </Body>
        </Card>

        <View style={styles.note}>
          <Text style={styles.noteText}>
            Make the first moderator: finish onboarding in the app, then run this in the SQL Editor — update public.profiles
            set role = &apos;admin&apos; where username = &apos;your_username&apos;;
          </Text>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: {
    padding: space.xl,
    gap: space.lg,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    paddingBottom: 64,
  },
  code: {
    backgroundColor: colors.low,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.line,
    padding: space.md,
    gap: 4,
  },
  codeText: { color: colors.primary, fontFamily: fonts.mono, fontSize: 12 },
  note: { backgroundColor: colors.blush, borderWidth: 2, borderColor: colors.line, borderRadius: radius.sm, padding: space.md },
  noteText: { color: colors.onBlush, fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 18 },
});
