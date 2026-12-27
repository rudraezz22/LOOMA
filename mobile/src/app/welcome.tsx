import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Body, Button, Icon, Logo, Page, Screen, Title, type IconName } from '@/components/ui';
import { colors, fonts, radius, shadow, space } from '@/theme';

const FEATURES: { no: string; icon: IconName; title: string; text: string }[] = [
  { no: '01', icon: 'flash-outline', title: 'Moments that move', text: 'Share an everyday moment. It stays up for a short time, then it fades.' },
  { no: '02', icon: 'flower-outline', title: 'Kindness pays', text: 'Earn points from real moments and send roses, sunflowers, or bouquets.' },
  { no: '03', icon: 'shield-checkmark-outline', title: 'Built safer', text: 'Age-matched spaces, consent-first messages, easy block and report.' },
];

export default function WelcomeScreen() {
  return (
    <Screen>
      <Page contentStyle={{ paddingTop: 18, gap: 24 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Logo size={26} tag />
          <View style={styles.ageTag}>
            <Text style={styles.ageTagText}>13+ ONLY</Text>
          </View>
        </View>

        <View style={{ gap: 12 }}>
          <Title size={44} style={{ lineHeight: 46 }}>
            The internet, happening
          </Title>
          <View style={{ flexDirection: 'row' }}>
            <View style={styles.nowSticker}>
              <Text style={styles.nowStickerText}>NOW</Text>
            </View>
          </View>
          <Body style={{ fontSize: 15, lineHeight: 22 }}>
            LOOMA is a social discovery platform where you share everyday moments, explore what&apos;s trending, and
            discover new people. Earn points through genuine contributions, use them for virtual gifts, and connect
            with people who match your interests.
          </Body>
          <View style={styles.fullForm}>
            <Text style={styles.fullFormText}>LOOMA = Live Online Moments &amp; Meetups Anywhere</Text>
          </View>
        </View>

        <View style={styles.heroPanel}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={styles.heroMeta}>NO ENDLESS FEED</Text>
            <Icon name="flash" size={22} color={colors.ink} />
          </View>
          <Text style={styles.heroTitle}>48 hours.{'\n'}Then it fades.</Text>
          <Text style={styles.heroSub}>Post today. Let it go tomorrow. Be here now.</Text>
        </View>

        <View style={styles.featureList}>
          {FEATURES.map((feature, index) => (
            <View key={feature.no} style={[styles.featureRow, index > 0 && styles.featureDivider]}>
              <View style={styles.featureNoBox}>
                <Text style={styles.featureNo}>{feature.no}</Text>
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                  <Icon name={feature.icon} size={17} color={colors.ink} />
                  <Text style={styles.featureTitle}>{feature.title}</Text>
                </View>
                <Body muted style={{ fontSize: 13, lineHeight: 19 }}>
                  {feature.text}
                </Body>
              </View>
            </View>
          ))}
        </View>

        <View style={{ gap: 10 }}>
          <Button title="Create my account" icon="arrow-forward" onPress={() => router.push('/sign-up')} />
          <Button title="I already have an account" variant="ghost" onPress={() => router.push('/sign-in')} />
        </View>

        <Text style={styles.legal}>
          LOOMA is for people aged 13 and over. Be kind, keep personal details private, and report anything that feels
          wrong.
        </Text>
      </Page>
    </Screen>
  );
}

const styles = StyleSheet.create({
  ageTag: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.xs,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  ageTagText: { fontFamily: fonts.monoBold, fontSize: 11, lineHeight: 15, color: colors.ink, letterSpacing: 0.4 },
  nowSticker: {
    backgroundColor: colors.blush,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.pill,
    paddingHorizontal: 20,
    paddingVertical: 2,
    transform: [{ rotate: '-2deg' }],
    ...shadow,
  },
  nowStickerText: { fontFamily: fonts.display, fontSize: 40, lineHeight: 46, color: colors.ink, letterSpacing: 1 },
  fullForm: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.xs,
    paddingHorizontal: 8,
    paddingVertical: 5,
    transform: [{ rotate: '-1deg' }],
  },
  fullFormText: { fontFamily: fonts.monoBold, fontSize: 10.5, lineHeight: 15, color: colors.ink, letterSpacing: 0.2 },
  heroPanel: {
    backgroundColor: colors.lime,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.md,
    padding: 16,
    gap: 10,
    ...shadow,
  },
  heroMeta: { fontFamily: fonts.monoBold, fontSize: 11, lineHeight: 15, letterSpacing: 0.8, color: colors.onLime },
  heroTitle: { fontFamily: fonts.display, fontSize: 34, lineHeight: 36, color: colors.ink, textTransform: 'uppercase' },
  heroSub: { fontFamily: fonts.semibold, fontSize: 13.5, lineHeight: 19, color: colors.onLime },
  featureList: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    ...shadow,
  },
  featureRow: { flexDirection: 'row', gap: 12, paddingVertical: 13 },
  featureDivider: { borderTopWidth: 2, borderTopColor: colors.ink },
  featureNoBox: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.lime,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureNo: { fontFamily: fonts.monoBold, fontSize: 12, lineHeight: 15, color: colors.onLime },
  featureTitle: { fontFamily: fonts.bold, fontSize: 15.5, lineHeight: 21, color: colors.ink },
  legal: {
    fontFamily: fonts.body,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    paddingHorizontal: space.md,
  },
});
