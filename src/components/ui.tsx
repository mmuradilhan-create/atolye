import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Platform, Pressable, RefreshControl, StyleSheet, Text,
  TextInput, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { backend } from '@/lib/backend';
import { useSession } from '@/state/session';
import { color, MAX_WIDTH, radius, shadow, space } from '@/theme';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export function Icon({ name, size = 22, tint = color.ink }: {
  name: IconName; size?: number; tint?: string;
}) {
  // Simge yanındaki yazıyı süsler; ekran okuyucu onu ayrıca okumasın.
  return <MaterialCommunityIcons name={name} size={size} color={tint} aria-hidden />;
}

/**
 * Yazı telefonun ayarıyla en çok iki katına çıkar. iPhone üç buçuk katına kadar büyütüyor; o boyda
 * altta sabit duran düğmeler ekranı doldurur, son düğmeye ulaşılamaz.
 */
const MAX_TEXT_SCALE = 2;

const VARIANTS = {
  title: { fontSize: 24, lineHeight: 30, fontWeight: '700' },
  heading: { fontSize: 19, lineHeight: 25, fontWeight: '700' },
  strong: { fontSize: 17, lineHeight: 23, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 24 },
  small: { fontSize: 14, lineHeight: 20 },
} satisfies Record<string, TextStyle>;

/** "13 mm" satır sonunda ikiye bölünmesin. */
const MEASURE = /(\d) (mm|cm|m|kg|gr?|V|Ah|W|ml|lt?|L|kum|inç|bar|ton|Nm)(?!\p{L})/gu;

export function T({ v = 'body', tint = color.ink, style, children, ...rest }: TextProps & {
  v?: keyof typeof VARIANTS; tint?: string;
}) {
  return (
    <Text
      maxFontSizeMultiplier={MAX_TEXT_SCALE} {...rest}
      accessibilityRole={v === 'title' || v === 'heading' ? 'header' : rest.accessibilityRole}
      style={[VARIANTS[v], { color: tint }, style]}
    >
      {typeof children === 'string' ? children.replace(MEASURE, '$1\u00a0$2') : children}
    </Text>
  );
}

/**
 * Kaydırılan sayfa; footer altta sabit durur. Klavye açılınca yazılan kutu klavyenin üstüne
 * kayar; keyboardGap, kutunun altında görünür kalacak boşluktur (öneri listesi için büyüt).
 * noHeader: üstünde başlık olmayan ekran; içerik saatin ve çentiğin altında kalmasın.
 */
export function Page({
  children, footer, onRefresh, refreshing = false, keyboardGap = 120, noHeader = false,
}: {
  children: ReactNode; footer?: ReactNode; onRefresh?: () => void; refreshing?: boolean;
  keyboardGap?: number; noHeader?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.page, noHeader && { paddingTop: insets.top }]}>
      {backend.demo && <DemoBanner />}
      <KeyboardAwareScrollView
        style={{ flex: 1 }} bottomOffset={keyboardGap}
        contentContainerStyle={[styles.content, !footer && { paddingBottom: insets.bottom + space.xl }]}
        // iPhone klavyesinde kapatma tuşu yok; aşağı çekince kapanır ve alttaki düğme görünür.
        keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
        refreshControl={onRefresh
          ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh}
              tintColor={color.green} colors={[color.green]} />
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

/** Örnek atölyenin her ekranında durur; gerçek sanılmasın ve çıkışı aranmasın. */
export function DemoBanner() {
  const { me, signOut } = useSession();
  if (!me) return null;
  return (
    <View style={styles.demo}>
      <T v="small" style={{ flex: 1 }}>Örnek atölye. Kayıtlar gerçek değildir.</T>
      <Pressable accessibilityRole="button" accessibilityLabel="Örnek atölyeden çık" onPress={signOut}
        hitSlop={8} style={({ pressed }) => [styles.demoOut, pressed && { opacity: 0.6 }]}>
        <T v="small" style={{ fontWeight: '700' }}>Çık</T>
      </Pressable>
    </View>
  );
}

/** Zeminsiz, yalnızca yazıdan oluşan düğme. */
export function LinkButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]}>
      <T v="strong" tint={color.green}>{label}</T>
    </Pressable>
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
    primary: { bg: color.green, down: color.greenDown, fg: color.onGreen },
    take: { bg: color.yellow, down: color.yellowDown, fg: color.onYellow },
    plain: { bg: color.surface, down: color.sunk, fg: color.ink },
    danger: { bg: color.surface, down: color.redTint, fg: color.red },
  }[kind];
  const off = disabled || busy;
  // Kapalı düğme soluklaşmaz, gri olur: yazısı parlak ışıkta da okunsun.
  const grey = disabled && !busy;
  const fg = grey ? color.quiet : look.fg;
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy }} disabled={off} onPress={onPress}
      style={({ pressed }) => [
        styles.button, (kind === 'plain' || kind === 'danger') && !grey && { borderColor: color.edge },
        { backgroundColor: grey ? color.sunk : pressed ? look.down : look.bg },
        pressed && styles.pressed, style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} tint={fg} /> : null}
      <T v="strong" tint={fg} style={{ flexShrink: 1, textAlign: 'center' }}>{label}</T>
    </Pressable>
  );
}

/** Yazı kutusu. Şifre kutusunda yazılanı gösteren göz düğmesi kendiliğinden çıkar. */
export function Field({
  label, hint, secureTextEntry, onFocus, onBlur, ...input
}: ComponentProps<typeof TextInput> & { label: string; hint?: string }) {
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <T v="small" tint={color.quiet}>{label}</T>
      <View style={{ justifyContent: 'center' }}>
        <TextInput
          accessibilityLabel={label} placeholderTextColor={color.hint}
          maxFontSizeMultiplier={MAX_TEXT_SCALE} {...input}
          secureTextEntry={secureTextEntry && !shown}
          onFocus={(e) => { setFocused(true); onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); onBlur?.(e); }}
          style={[
            styles.input, input.multiline && { minHeight: 88, textAlignVertical: 'top' },
            secureTextEntry && { paddingRight: 52 }, focused && { borderColor: color.ink },
          ]}
        />
        {secureTextEntry && (
          <Pressable accessibilityRole="button" onPress={() => setShown(!shown)} style={styles.eye}
            accessibilityLabel={shown ? 'Yazdığını gizle' : 'Yazdığını göster'}>
            <Icon name={shown ? 'eye-off-outline' : 'eye-outline'} size={24} tint={color.quiet} />
          </Pressable>
        )}
      </View>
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
      style={({ pressed }) => [
        styles.chip, selected && styles.chipOn,
        pressed && [styles.pressed, { backgroundColor: selected ? color.greenDown : color.sunk }],
      ]}>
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
      accessibilityRole={multiple ? 'checkbox' : 'radio'}
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      accessibilityState={{ checked: selected }} onPress={onPress}
      style={({ pressed }) => [
        styles.choice, selected && styles.choiceOn,
        pressed && [styles.pressed, { backgroundColor: color.sunk }],
      ]}
    >
      <Icon name={icon} size={24} tint={selected ? color.green : color.quiet} />
      <View style={{ flex: 1 }}>
        <T v="strong">{label}</T>
        {detail && <T v="small" tint={color.quiet}>{detail}</T>}
      </View>
    </Pressable>
  );
}

/** accessibilityLiveRegion yalnızca Android'de çalışır; iPhone'da yeni yazıyı ekran okuyucuya biz söyletiriz. */
function useSpoken(text: string | undefined) {
  useEffect(() => {
    if (Platform.OS === 'ios' && text) AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
}

const NOTICE: Record<'info' | 'done' | 'error', {
  bg: string; edge: string; tint: string; icon: IconName;
}> = {
  info: { bg: color.yellowTint, edge: '#D9B95A', tint: color.amber, icon: 'information' },
  done: { bg: color.greenTint, edge: '#8DB3A2', tint: color.green, icon: 'check-circle' },
  error: { bg: color.redTint, edge: '#E3A19B', tint: color.red, icon: 'alert-circle' },
};

export function Notice({ text, tone = 'info', action, onAction }: {
  text: string; tone?: 'info' | 'done' | 'error'; action?: string; onAction?: () => void;
}) {
  const look = NOTICE[tone];
  useSpoken(text);
  return (
    <View accessibilityLiveRegion="polite"
      style={[styles.notice, { backgroundColor: look.bg, borderColor: look.edge }]}>
      <Icon name={look.icon} size={24} tint={look.tint} />
      <View style={{ flex: 1, gap: space.s }}>
        <T>{text}</T>
        {action && onAction && (
          <Pressable accessibilityRole="button" onPress={onAction} hitSlop={4}
            style={({ pressed }) => [
              styles.noticeAction, { borderColor: look.tint }, pressed && { backgroundColor: color.sunk },
            ]}>
            <T v="small" style={{ fontWeight: '700' }}>{action}</T>
          </Pressable>
        )}
      </View>
    </View>
  );
}

export function Empty({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}><Icon name={icon} size={40} tint={color.quiet} /></View>
      <T v="heading" style={{ textAlign: 'center' }}>{title}</T>
      <T tint={color.quiet} style={{ textAlign: 'center', maxWidth: 320 }}>{text}</T>
    </View>
  );
}

export function Loading({ text }: { text?: string }) {
  useSpoken(text);
  return (
    <View style={styles.empty} accessibilityLiveRegion="polite">
      <ActivityIndicator size="large" color={color.green} accessibilityLabel={text ?? 'Yükleniyor'} />
      {text && <T tint={color.quiet} style={{ textAlign: 'center' }}>{text}</T>}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.page },
  content: {
    padding: space.l, gap: space.m, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center',
  },
  footer: {
    backgroundColor: color.surface, borderTopWidth: 1,
    borderTopColor: color.line, paddingHorizontal: space.l, paddingTop: space.m,
  },
  footerInner: { width: '100%', maxWidth: MAX_WIDTH - 2 * space.l, alignSelf: 'center', gap: space.s },
  demo: {
    backgroundColor: color.yellowTint, paddingVertical: 6, paddingHorizontal: space.l,
    flexDirection: 'row', alignItems: 'center', gap: space.m,
  },
  demoOut: {
    minHeight: 32, justifyContent: 'center', paddingHorizontal: space.l, borderRadius: radius.l,
    borderWidth: 1, borderColor: color.amber, backgroundColor: color.surface,
  },
  link: {
    alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: space.m,
  },
  card: { backgroundColor: color.surface, borderRadius: radius.m, padding: space.m, ...shadow },
  /** Basınca hafifçe içeri gider; eldivenle basan kişi düğmenin dokunuşu aldığını görür. */
  pressed: { transform: [{ scale: 0.98 }] },
  button: {
    minHeight: 54, borderRadius: radius.m, borderWidth: 1, borderColor: 'transparent',
    paddingHorizontal: space.m, paddingVertical: space.s, gap: space.s,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
  },
  input: {
    minHeight: 52, borderWidth: 1.5, borderColor: color.field, borderRadius: radius.m,
    backgroundColor: color.surface, paddingHorizontal: space.m, paddingVertical: space.s,
    fontSize: 17, color: color.ink,
  },
  eye: {
    position: 'absolute', right: 2, width: 48, height: 48, alignItems: 'center', justifyContent: 'center',
  },
  choice: {
    flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 56, padding: space.m,
    borderRadius: radius.m, borderWidth: 1.5, borderColor: color.edge, backgroundColor: color.surface,
  },
  chip: {
    minHeight: 40, justifyContent: 'center', paddingHorizontal: space.m, borderRadius: radius.l,
    borderWidth: 1, borderColor: color.edge, backgroundColor: color.surface,
  },
  chipOn: { borderColor: color.green, backgroundColor: color.green },
  choiceOn: { borderColor: color.green, backgroundColor: color.greenTint },
  notice: { flexDirection: 'row', gap: space.m, padding: space.m, borderRadius: radius.m, borderWidth: 1 },
  noticeAction: {
    alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center', paddingHorizontal: space.l,
    borderRadius: radius.l, borderWidth: 1, backgroundColor: color.surface,
  },
  empty: {
    alignItems: 'center', justifyContent: 'center', gap: space.s, paddingVertical: space.xxl,
    paddingHorizontal: space.l,
  },
  emptyIcon: {
    width: 80, height: 80, borderRadius: 40, marginBottom: space.s, backgroundColor: color.sunk,
    alignItems: 'center', justifyContent: 'center',
  },
});
