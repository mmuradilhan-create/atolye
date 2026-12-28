import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps, ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { backend } from '@/lib/backend';
import { color, MAX_WIDTH, radius, shadow, space } from '@/theme';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export function Icon({ name, size = 22, tint = color.ink }: {
  name: IconName; size?: number; tint?: string;
}) {
  return <MaterialCommunityIcons name={name} size={size} color={tint} />;
}

const VARIANTS = {
  title: { fontSize: 24, lineHeight: 30, fontWeight: '700' },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '700' },
  strong: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 23 },
  small: { fontSize: 14, lineHeight: 19 },
} satisfies Record<string, TextStyle>;

export function T({ v = 'body', tint = color.ink, style, ...rest }: TextProps & {
  v?: keyof typeof VARIANTS; tint?: string;
}) {
  return (
    <Text
      {...rest}
      accessibilityRole={v === 'title' || v === 'heading' ? 'header' : rest.accessibilityRole}
      style={[VARIANTS[v], { color: tint }, style]}
    />
  );
}

/**
 * Kaydırılan sayfa; footer altta sabit durur. Klavye açılınca yazılan kutu klavyenin üstüne
 * kayar; keyboardGap, kutunun altında görünür kalacak boşluktur (öneri listesi için büyüt).
 */
export function Page({ children, footer, onRefresh, refreshing = false, keyboardGap = 120 }: {
  children: ReactNode; footer?: ReactNode; onRefresh?: () => void; refreshing?: boolean;
  keyboardGap?: number;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.page}>
      {backend.demo && <DemoBanner />}
      <KeyboardAwareScrollView
        style={{ flex: 1 }} bottomOffset={keyboardGap}
        contentContainerStyle={[styles.content, !footer && { paddingBottom: insets.bottom + space.xl }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh
          ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={color.green} />
          : undefined}
      >
        {children}
      </KeyboardAwareScrollView>
      {footer && (
        <View style={[styles.footer, { paddingBottom: insets.bottom + space.m }]}>
          <View style={styles.footerInner}>{footer}</View>
        </View>
      )}
    </View>
  );
}

function DemoBanner() {
  return (
    <View style={styles.demo}>
      <T v="small" style={{ textAlign: 'center' }}>
        Deneme sürümü: kayıtlar geçici, tanıma sonucu örnek
      </T>
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Button({
  label, onPress, kind = 'primary', icon, busy = false, disabled = false, style,
}: {
  label: string; onPress: () => void; kind?: 'primary' | 'take' | 'plain' | 'danger';
  icon?: IconName; busy?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const look = {
    primary: { bg: color.green, fg: color.onGreen, border: color.green },
    take: { bg: color.yellow, fg: color.onYellow, border: color.yellow },
    plain: { bg: color.surface, fg: color.ink, border: color.line },
    danger: { bg: color.surface, fg: color.red, border: color.line },
  }[kind];
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy }} disabled={off} onPress={onPress}
      style={({ pressed }) => [
        styles.button, { backgroundColor: look.bg, borderColor: look.border },
        disabled && !busy && { opacity: 0.45 }, pressed && { opacity: 0.8 }, style,
      ]}
    >
      {busy ? <ActivityIndicator color={look.fg} />
        : icon ? <Icon name={icon} tint={look.fg} /> : null}
      <T v="strong" tint={look.fg} style={{ flexShrink: 1, textAlign: 'center' }}>{label}</T>
    </Pressable>
  );
}

export function Field({ label, hint, ...input }: ComponentProps<typeof TextInput> & {
  label: string; hint?: string;
}) {
  return (
    <View style={{ gap: space.xs }}>
      <T v="small" tint={color.quiet}>{label}</T>
      <TextInput
        accessibilityLabel={label} placeholderTextColor="#7D8A82" {...input}
        style={[styles.input, input.multiline && { minHeight: 88, textAlignVertical: 'top' }]}
      />
      {hint && <T v="small" tint={color.quiet}>{hint}</T>}
    </View>
  );
}

/** Yan yana duran küçük seçim düğmesi. */
export function Chip({ label, selected = false, onPress }: {
  label: string; selected?: boolean; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }}
      onPress={onPress} hitSlop={4}
      style={({ pressed }) => [styles.chip, selected && styles.chipOn, pressed && { opacity: 0.8 }]}>
      <T v="small" tint={selected ? color.onGreen : color.ink}>{label}</T>
    </Pressable>
  );
}

/** Tek seçimlik liste satırı. */
export function Choice({ label, detail, selected, onPress, multiple = false }: {
  label: string; detail?: string; selected: boolean; onPress: () => void; multiple?: boolean;
}) {
  const icon: IconName = multiple
    ? (selected ? 'checkbox-marked' : 'checkbox-blank-outline')
    : (selected ? 'radiobox-marked' : 'radiobox-blank');
  return (
    <Pressable
      accessibilityRole={multiple ? 'checkbox' : 'radio'} accessibilityLabel={label}
      accessibilityState={{ checked: selected }} onPress={onPress}
      style={({ pressed }) => [
        styles.choice, selected && styles.choiceOn, pressed && { opacity: 0.8 },
      ]}
    >
      <Icon name={icon} tint={selected ? color.green : color.quiet} />
      <View style={{ flex: 1 }}>
        <T v="strong">{label}</T>
        {detail && <T v="small" tint={color.quiet}>{detail}</T>}
      </View>
    </Pressable>
  );
}

const NOTICE: Record<'info' | 'done' | 'error', { bg: string; tint: string; icon: IconName }> = {
  info: { bg: color.yellowTint, tint: color.amber, icon: 'information-outline' },
  done: { bg: color.greenTint, tint: color.green, icon: 'check-circle-outline' },
  error: { bg: color.redTint, tint: color.red, icon: 'alert-circle-outline' },
};

export function Notice({ text, tone = 'info', action, onAction }: {
  text: string; tone?: 'info' | 'done' | 'error'; action?: string; onAction?: () => void;
}) {
  const look = NOTICE[tone];
  return (
    <View accessibilityLiveRegion="polite" style={[styles.notice, { backgroundColor: look.bg }]}>
      <Icon name={look.icon} tint={look.tint} />
      <View style={{ flex: 1, gap: space.xs }}>
        <T v="small">{text}</T>
        {action && onAction && (
          <Pressable accessibilityRole="button" onPress={onAction} hitSlop={10}>
            <T v="small" style={{ fontWeight: '700', textDecorationLine: 'underline' }}>{action}</T>
          </Pressable>
        )}
      </View>
    </View>
  );
}

export function Empty({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  return (
    <View style={styles.empty}>
      <Icon name={icon} size={40} tint={color.quiet} />
      <T v="heading" style={{ textAlign: 'center' }}>{title}</T>
      <T tint={color.quiet} style={{ textAlign: 'center' }}>{text}</T>
    </View>
  );
}

export function Loading({ text }: { text?: string }) {
  return (
    <View style={styles.empty}>
      <ActivityIndicator size="large" color={color.green} />
      {text && <T tint={color.quiet}>{text}</T>}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.page },
  content: {
    padding: space.l, gap: space.m, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center',
  },
  footer: {
    backgroundColor: color.surface, borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line, paddingHorizontal: space.l, paddingTop: space.m,
  },
  footerInner: { width: '100%', maxWidth: MAX_WIDTH - 2 * space.l, alignSelf: 'center', gap: space.s },
  demo: { backgroundColor: color.yellowTint, paddingVertical: 6, paddingHorizontal: space.l },
  card: { backgroundColor: color.surface, borderRadius: radius.m, padding: space.m, ...shadow },
  button: {
    minHeight: 54, borderRadius: radius.m, borderWidth: 1, paddingHorizontal: space.l,
    paddingVertical: space.s, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: space.s,
  },
  input: {
    minHeight: 50, borderWidth: 1, borderColor: color.line, borderRadius: radius.s,
    backgroundColor: color.surface, paddingHorizontal: space.m, paddingVertical: space.s,
    fontSize: 16, color: color.ink,
  },
  choice: {
    flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 54, padding: space.m,
    borderRadius: radius.s, borderWidth: 1, borderColor: color.line, backgroundColor: color.surface,
  },
  chip: {
    minHeight: 40, justifyContent: 'center', paddingHorizontal: space.m, borderRadius: radius.l,
    borderWidth: 1, borderColor: color.line, backgroundColor: color.surface,
  },
  chipOn: { borderColor: color.green, backgroundColor: color.green },
  choiceOn: { borderColor: color.green, backgroundColor: color.greenTint },
  notice: { flexDirection: 'row', gap: space.s, padding: space.m, borderRadius: radius.s },
  empty: { alignItems: 'center', justifyContent: 'center', gap: space.s, padding: space.xxl },
});
