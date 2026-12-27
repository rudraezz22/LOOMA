import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { colors, fonts, maxWidth, radius, shadow, shadowSm, space } from '@/theme';

export type IconName = keyof typeof Ionicons.glyphMap;

export function Icon({ name, size = 22, color = colors.ink }: { name: IconName; size?: number; color?: string }) {
  return <Ionicons name={name} size={size} color={color} />;
}

export function Logo({ size = 24, tag = false, color = colors.ink }: { size?: number; tag?: boolean; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Text
        style={{
          fontFamily: fonts.display,
          fontSize: size,
          lineHeight: size * 1.14,
          letterSpacing: 0.4,
          color,
        }}>
        LOOMA
      </Text>
      {tag ? (
        <View style={styles.liveTag}>
          <Text style={styles.liveTagText}>LIVE</Text>
        </View>
      ) : null}
    </View>
  );
}

export function Screen({ children }: { children: ReactNode }) {
  return <View style={{ flex: 1, backgroundColor: colors.bg }}>{children}</View>;
}

export function Page({
  children,
  refreshing,
  onRefresh,
  contentStyle,
}: {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  return (
    <ScrollView
      style={{ flex: 1 }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={Boolean(refreshing)}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
          />
        ) : undefined
      }
      contentContainerStyle={[
        { padding: 16, paddingBottom: 128, width: '100%', maxWidth, alignSelf: 'center' },
        contentStyle,
      ]}>
      {children}
    </ScrollView>
  );
}

export function Header({ title, onBack, right }: { title: string; onBack?: () => void; right?: ReactNode }) {
  return (
    <View style={styles.header}>
      <View style={styles.headerInner}>
        <View style={styles.headerSide}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            hitSlop={6}
            onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/main')))}
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed, pressed && styles.noShadow]}>
            <Icon name="arrow-back" size={20} color={colors.ink} />
          </Pressable>
        </View>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {title}
        </Text>
        <View style={[styles.headerSide, { alignItems: 'flex-end' }]}>{right}</View>
      </View>
    </View>
  );
}

export function Title({
  children,
  style,
  size = 32,
  numberOfLines,
}: {
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  size?: number;
  numberOfLines?: number;
}) {
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[
        {
          fontFamily: fonts.display,
          fontSize: size,
          lineHeight: size * 1.08,
          letterSpacing: 0.3,
          color: colors.ink,
          textTransform: 'uppercase',
        },
        style,
      ]}>
      {children}
    </Text>
  );
}

export function Heading({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[{ fontFamily: fonts.bold, fontSize: 16, lineHeight: 22, color: colors.ink }, style]}>{children}</Text>;
}

export function Kicker({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return (
    <Text
      style={[
        { fontFamily: fonts.monoBold, fontSize: 11, lineHeight: 15, letterSpacing: 0.6, color: colors.muted, textTransform: 'uppercase' },
        style,
      ]}>
      {children}
    </Text>
  );
}

export function Body({
  children,
  muted = false,
  style,
  numberOfLines,
}: {
  children: ReactNode;
  muted?: boolean;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[{ fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: muted ? colors.muted : colors.ink }, style]}>
      {children}
    </Text>
  );
}

export function Card({
  children,
  style,
  onPress,
  tone = 'white',
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  tone?: 'white' | 'low' | 'lime' | 'blush' | 'teal';
}) {
  const toneStyle: ViewStyle =
    tone === 'lime'
      ? { backgroundColor: colors.lime }
      : tone === 'blush'
        ? { backgroundColor: colors.blush }
        : tone === 'teal'
          ? { backgroundColor: colors.teal }
          : tone === 'low'
            ? { backgroundColor: colors.low }
            : { backgroundColor: colors.surface };

  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [styles.card, toneStyle, style, pressed && styles.pressed, pressed && styles.noShadow]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[styles.card, toneStyle, style]}>{children}</View>;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  style,
  small = false,
  icon,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent';
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
  icon?: IconName;
}) {
  const isDisabled = disabled || loading;
  const palette = {
    primary: { bg: colors.primary, fg: colors.primaryInk, border: colors.ink, shadowed: true },
    secondary: { bg: colors.lime, fg: colors.onLime, border: colors.ink, shadowed: true },
    accent: { bg: colors.blush, fg: colors.onBlush, border: colors.ink, shadowed: true },
    ghost: { bg: colors.surface, fg: colors.ink, border: colors.ink, shadowed: false },
    danger: { bg: colors.danger, fg: '#FFFFFF', border: colors.ink, shadowed: true },
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderWidth: 2,
          paddingVertical: small ? 8 : 13,
          paddingHorizontal: small ? 12 : 16,
          borderRadius: radius.sm,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: 8,
        },
        palette.shadowed && !isDisabled ? shadowSm : null,
        pressed && styles.pressed,
        pressed && styles.noShadow,
        isDisabled && { opacity: 0.45 },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={palette.fg} size="small" />
      ) : (
        <>
          {icon ? <Icon name={icon} size={small ? 15 : 18} color={palette.fg} /> : null}
          <Text
            style={{
              color: palette.fg,
              fontFamily: fonts.bold,
              fontSize: small ? 12.5 : 14,
              lineHeight: small ? 17 : 19,
              letterSpacing: 0.1,
            }}>
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

export function Field({
  label,
  hint,
  ...props
}: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.muted}
        selectionColor={colors.primary}
        style={[
          styles.input,
          props.multiline && { minHeight: 96, textAlignVertical: 'top', paddingTop: 10 },
          props.style,
        ]}
        {...props}
      />
      {hint ? <Text style={{ fontFamily: fonts.body, fontSize: 12, color: colors.muted, lineHeight: 17 }}>{hint}</Text> : null}
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  tone = 'ink',
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  tone?: 'ink' | 'lime';
}) {
  const style = {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: selected ? (tone === 'lime' ? colors.lime : colors.ink) : colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    ...(selected && tone === 'lime' ? shadowSm : null),
  } as const;
  const text = (
    <Text
      style={{
        fontFamily: fonts.semibold,
        fontSize: 12,
        lineHeight: 16,
        color: selected ? (tone === 'lime' ? colors.onLime : colors.surface) : colors.ink,
      }}>
      {label}
    </Text>
  );
  if (!onPress) return <View style={style}>{text}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(selected) }}
      onPress={onPress}
      style={({ pressed }) => [style, pressed && { opacity: 0.8 }]}>
      {text}
    </Pressable>
  );
}

export function Avatar({ uri, name, size = 44 }: { uri?: string | null; name?: string; size?: number }) {
  const initial = (name ?? '?').trim().charAt(0).toUpperCase() || '?';
  const frame = {
    width: size,
    height: size,
    borderRadius: size,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.teal,
    overflow: 'hidden' as const,
  };
  if (uri) {
    return <Image source={{ uri }} style={frame} resizeMode="cover" />;
  }
  return (
    <View style={[frame, { alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ color: colors.onTeal, fontFamily: fonts.display, fontSize: size * 0.46, lineHeight: size * 0.52 }}>
        {initial}
      </Text>
    </View>
  );
}

export function Banner({ kind = 'error', message }: { kind?: 'error' | 'success' | 'info'; message: string }) {
  const palette = {
    error: { bg: colors.dangerSoft, fg: colors.onDangerSoft, icon: 'alert-circle' as IconName },
    success: { bg: colors.successSoft, fg: colors.onSuccessSoft, icon: 'checkmark-circle' as IconName },
    info: { bg: colors.teal, fg: colors.onTeal, icon: 'information-circle' as IconName },
  }[kind];
  return (
    <View
      style={{
        backgroundColor: palette.bg,
        borderRadius: radius.sm,
        borderWidth: 2,
        borderColor: colors.ink,
        paddingHorizontal: 10,
        paddingVertical: 9,
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 8,
      }}>
      <Icon name={palette.icon} size={17} color={palette.fg} />
      <Text style={{ color: palette.fg, fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 18, flex: 1 }}>{message}</Text>
    </View>
  );
}

export function Badge({
  label,
  tone = 'neutral',
  icon,
  rotate,
}: {
  label: string;
  tone?: 'neutral' | 'lime' | 'coral' | 'blush' | 'teal' | 'primary' | 'gold' | 'success' | 'danger' | 'ink';
  icon?: IconName;
  rotate?: string;
}) {
  const palette = {
    neutral: { bg: colors.low, fg: colors.muted },
    ink: { bg: colors.ink, fg: colors.bg },
    primary: { bg: colors.coral, fg: colors.onCoral },
    coral: { bg: colors.coral, fg: colors.onCoral },
    lime: { bg: colors.lime, fg: colors.onLime },
    gold: { bg: colors.lime, fg: colors.onLime },
    blush: { bg: colors.blush, fg: colors.onBlush },
    teal: { bg: colors.teal, fg: colors.onTeal },
    success: { bg: colors.successSoft, fg: colors.onSuccessSoft },
    danger: { bg: colors.dangerSoft, fg: colors.onDangerSoft },
  }[tone];
  return (
    <View
      style={{
        backgroundColor: palette.bg,
        borderWidth: 1,
        borderColor: colors.ink,
        paddingHorizontal: 6,
        paddingVertical: 3,
        borderRadius: radius.xs,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        transform: rotate ? [{ rotate }] : undefined,
      }}>
      {icon ? <Icon name={icon} size={11} color={palette.fg} /> : null}
      <Text
        style={{
          color: palette.fg,
          fontFamily: fonts.monoBold,
          fontSize: 10.5,
          lineHeight: 14,
          letterSpacing: 0.3,
          textTransform: 'uppercase',
        }}>
        {label}
      </Text>
    </View>
  );
}

export function EmptyState({
  icon = 'sparkles-outline',
  title,
  message,
  actionLabel,
  onAction,
}: {
  icon?: IconName;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 40, paddingHorizontal: 16, gap: 8 }}>
      <View
        style={{
          width: 58,
          height: 58,
          borderRadius: radius.sm,
          backgroundColor: colors.blush,
          borderWidth: 2,
          borderColor: colors.ink,
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 6,
          ...shadowSm,
        }}>
        <Icon name={icon} size={26} color={colors.ink} />
      </View>
      <Title size={22} style={{ textAlign: 'center' }}>
        {title}
      </Title>
      <Body muted style={{ textAlign: 'center', maxWidth: 300 }}>
        {message}
      </Body>
      {actionLabel && onAction ? (
        <Button title={actionLabel} onPress={onAction} style={{ marginTop: 10 }} small />
      ) : null}
    </View>
  );
}

export function LoadingView({ label = 'Loading…' }: { label?: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32, backgroundColor: colors.bg }}>
      <ActivityIndicator color={colors.primary} size="large" />
      <Text style={{ color: colors.muted, fontFamily: fonts.mono, fontSize: 12 }}>{label}</Text>
    </View>
  );
}

export function Divider() {
  return <View style={{ height: 2, backgroundColor: colors.ink }} />;
}

export function Dialog({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>{children}</View>
      </View>
    </Modal>
  );
}

export function ScreenTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, marginBottom: space.lg }}>
      <View style={{ flex: 1, gap: 4 }}>
        <Title size={32}>{title}</Title>
        {subtitle ? <Body muted style={{ fontSize: 13 }}>{subtitle}</Body> : null}
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 16,
    borderWidth: 2,
    borderColor: colors.ink,
    ...shadow,
  },
  pressed: { transform: [{ translateX: 2 }, { translateY: 2 }] },
  noShadow: { boxShadow: 'none', elevation: 0, shadowOpacity: 0 },
  liveTag: {
    backgroundColor: colors.lime,
    borderWidth: 1,
    borderColor: colors.ink,
    borderRadius: radius.xs,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  liveTagText: { fontFamily: fonts.monoBold, fontSize: 10.5, lineHeight: 13, color: colors.onLime, letterSpacing: 0.4 },
  header: {
    backgroundColor: colors.bg,
    borderBottomWidth: 2,
    borderBottomColor: colors.ink,
  },
  headerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    height: 56,
    gap: 8,
    width: '100%',
    maxWidth: maxWidth + 32,
    alignSelf: 'center',
  },
  headerSide: { minWidth: 44, justifyContent: 'center' },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    ...shadowSm,
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: fonts.display,
    fontSize: 22,
    lineHeight: 26,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: colors.ink,
  },
  label: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 18, color: colors.ink },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.ink,
  },
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
    maxWidth: 520,
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderWidth: 2,
    borderBottomWidth: 0,
    borderColor: colors.ink,
    padding: 20,
    paddingBottom: 28,
    gap: 14,
  },
});
