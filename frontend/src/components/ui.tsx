import { ChevronDown, ChevronUp, type LucideIcon } from '@/components/icons';
import { type ReactNode, useState } from 'react';
import {
  ActivityIndicator, Platform, Pressable, type PressableStateCallbackType, ScrollView, type StyleProp, Text, TextInput,
  type TextInputProps, type TextProps, View, type ViewProps, type ViewStyle,
} from 'react-native';


import { useInsets } from '@/lib/insets';
import { useInFlow } from '@/lib/nav';
import { BAR, font, mark, type Palette, radius, space, useTheme, useWide } from '@/theme';

import { Lens } from './Lens';

type WebState = PressableStateCallbackType & { hovered?: boolean; focused?: boolean };
type Variant = 'hero' | 'title' | 'heading' | 'body' | 'strong' | 'small' | 'label';

const TYPE: Record<Variant, { fontFamily: string; fontSize: number; lineHeight: number; letterSpacing?: number }> = {
  hero: { fontFamily: font.display, fontSize: 50, lineHeight: 50, letterSpacing: -1.8 },
  title: { fontFamily: font.display, fontSize: 32, lineHeight: 36, letterSpacing: -1 },
  heading: { fontFamily: font.display, fontSize: 19, lineHeight: 24, letterSpacing: -0.2 },
  body: { fontFamily: font.body, fontSize: 16, lineHeight: 24 },
  strong: { fontFamily: font.strong, fontSize: 16, lineHeight: 22 },
  small: { fontFamily: font.body, fontSize: 14, lineHeight: 20 },
  label: { fontFamily: font.medium, fontSize: 14, lineHeight: 18 },
};

export function Txt({ v = 'body', tone = 'ink', style, ...rest }: TextProps & { v?: Variant; tone?: keyof Omit<Palette, 'series'> }) {
  const t = useTheme();
  const heading = v === 'hero' || v === 'title' || v === 'heading';
  return (
    <Text
      accessibilityRole={heading ? 'header' : undefined}
      aria-level={v === 'hero' || v === 'title' ? 1 : heading ? 2 : undefined}
      {...rest}
      style={[TYPE[v], { color: t[tone] }, style]}
    />
  );
}

/** Di web, glass.css menampilkan garis fokus hanya untuk keyboard. */
export function focusRing(t: Palette, focused?: boolean): ViewStyle {
  return focused && Platform.OS !== 'web' ? { outlineColor: t.pen, outlineWidth: 3, outlineStyle: 'solid', outlineOffset: 2 } as ViewStyle : {};
}

interface ButtonProps {
  label: string; onPress: () => void; kind?: 'primary' | 'quiet' | 'plain' | 'danger'; icon?: LucideIcon;
  disabled?: boolean; busy?: boolean; style?: StyleProp<ViewStyle>; hint?: string;
}

export function Button({ label, onPress, kind = 'primary', icon: Icon, disabled, busy, style, hint }: ButtonProps) {
  const t = useTheme();
  const color = disabled ? t.soft : kind === 'primary' ? t.onPen : kind === 'danger' ? t.stamp : t.pen;
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={hint ?? label} accessibilityState={{ disabled: !!off, busy: !!busy }}
      {...mark({ button: disabled ? 'off' : kind })} disabled={off} onPress={onPress}
      style={(s) => {
        const { hovered, focused, pressed } = s as WebState;
        return [{
          minHeight: 48, paddingHorizontal: kind === 'plain' ? space.s : 20, borderRadius: radius.pill,
          flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s,
          backgroundColor: disabled && kind !== 'plain' ? t.sunk : kind === 'primary' ? t.pen : kind === 'quiet' ? t.penWash : kind === 'danger' ? t.stampWash : 'transparent',
          opacity: disabled ? 0.7 : kind === 'plain' && hovered ? 0.75 : 1,
          transform: [{ scale: pressed ? 0.95 : 1 }],
        }, focusRing(t, focused), style];
      }}>
      {busy ? <ActivityIndicator size="small" color={color} /> : Icon ? <Icon size={18} color={color} /> : null}
      <Text style={[TYPE.strong, { color, flexShrink: 1, textAlign: 'center' }]}>{label}</Text>
    </Pressable>
  );
}

export function Sheet({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <Glass style={[{ padding: 20, gap: space.m }, style]}>{children}</Glass>;
}

/** Panel kaca. `picked` menyala saat dipilih, `lift` terangkat saat disentuh kursor. */
export function Glass({ children, style, picked, lift }: { children: ReactNode; style?: StyleProp<ViewStyle>; picked?: boolean; lift?: boolean }) {
  const t = useTheme();
  return (
    <View {...mark({ glass: picked ? 'picked' : 'panel', ...(lift ? { lift: '' } : {}) })} style={[{ borderRadius: radius.m }, Platform.OS === 'web' ? null : { backgroundColor: t.sheet }, style]}>
      {children}
    </View>
  );
}

/** Panel yang isinya dilipat. Ringkasannya cukup dibaca tanpa membuka. */
export function Fold({ title, summary, children }: { title: string; summary: string; children: ReactNode }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const Icon = open ? ChevronUp : ChevronDown;
  return (
    <Glass>
      <Pressable
        accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open} onPress={() => setOpen(!open)}
        style={(s) => [{ flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: space.l, paddingHorizontal: 20, borderRadius: radius.m }, focusRing(t, (s as WebState).focused)]}>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt v="strong">{title}</Txt>
          <Txt v="small" tone="soft">{summary}</Txt>
        </View>
        <Icon size={20} color={t.soft} />
      </Pressable>
      {open ? <View style={{ padding: 20, paddingTop: 0, gap: space.l }}>{children}</View> : null}
    </Glass>
  );
}

/** Bilah melayang yang membiaskan isi halaman di belakangnya. */
export function LensBar({ children, style, ...rest }: ViewProps) {
  const t = useTheme();
  return (
    <View {...rest} {...mark({ glass: 'lens' })} style={[{ borderRadius: radius.pill }, Platform.OS === 'web' ? null : { backgroundColor: t.solid }, style]}>
      <Lens />
      {children}
    </View>
  );
}

/** Batang nilai 0 sampai 1. */
export function Meter({ value }: { value: number }) {
  const t = useTheme();
  return (
    <View style={{ height: 8, borderRadius: 4, backgroundColor: t.line, overflow: 'hidden' }}>
      <View {...mark({ meter: '' })} style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, height: 8, borderRadius: 4, backgroundColor: t.series[0] }} />
    </View>
  );
}

export function Chip({ label, selected, onPress, role = 'radio' }: { label: string; selected: boolean; onPress: () => void; role?: 'radio' | 'checkbox' }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole={role} accessibilityState={{ checked: selected }} aria-checked={selected} onPress={onPress} {...mark({ chip: '' })}
      style={(s) => [{
        minHeight: 40, paddingHorizontal: 14, justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1.5,
        borderColor: selected ? t.pen : (s as WebState).hovered ? t.soft : t.line, backgroundColor: selected ? t.pen : t.sunk,
      }, focusRing(t, (s as WebState).focused)]}>
      <Txt v="label" tone={selected ? 'onPen' : 'ink'}>{label}</Txt>
    </Pressable>
  );
}

export function Chips<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <View style={{ gap: space.s }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Txt v="label">{label}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
        {options.map((o) => <Chip key={o.value} label={o.label} selected={o.value === value} onPress={() => onChange(o.value)} />)}
      </View>
    </View>
  );
}

export function Field({ label, style, ...rest }: TextInputProps & { label: string }) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Txt v="label">{label}</Txt>
      <TextInput
        accessibilityLabel={label} placeholderTextColor={t.soft} {...rest}
        onFocus={(e) => { setFocused(true); rest.onFocus?.(e); }} onBlur={(e) => { setFocused(false); rest.onBlur?.(e); }}
        style={[TYPE.body, {
          color: t.ink, backgroundColor: t.sunk, borderRadius: radius.s, borderWidth: 1.5, borderColor: focused ? t.pen : t.line,
          paddingHorizontal: space.m, paddingVertical: 11, minHeight: 48, outlineStyle: 'none',
        } as never, style]}
      />
    </View>
  );
}

export function Banner({ children, tone = 'pen', icon: Icon }: { children: ReactNode; tone?: 'pen' | 'stamp' | 'good'; icon?: LucideIcon }) {
  const t = useTheme();
  const wash = { pen: t.penWash, stamp: t.stampWash, good: t.goodWash }[tone];
  return (
    <View style={{ flexDirection: 'row', gap: space.m, padding: space.m, borderRadius: radius.s, backgroundColor: wash, alignItems: 'flex-start' }}>
      {Icon ? <Icon size={18} color={t[tone]} style={{ marginTop: 1 }} /> : null}
      <View style={{ flex: 1, gap: space.s }}>{typeof children === 'string' ? <Txt v="small">{children}</Txt> : children}</View>
    </View>
  );
}

export function Loading({ label = 'Memuat' }: { label?: string }) {
  const t = useTheme();
  return (
    <View style={{ padding: space.xxl, alignItems: 'center', gap: space.m }} accessibilityLiveRegion="polite">
      <ActivityIndicator color={t.pen} />
      <Txt v="small" tone="soft">{label}</Txt>
    </View>
  );
}

/**
 * Kerangka halaman. Isi bergulir di belakang bilah kaca atas dan bawah.
 * Di layar lebar, `aside` menetap di kiri; di ponsel ia tampil di atas.
 */
export function Page({ children, aside, footer, narrow }: { children: ReactNode; aside?: ReactNode; footer?: ReactNode; narrow?: boolean }) {
  const wide = useWide();
  const inFlow = useInFlow();
  const insets = useInsets();
  const [footerHeight, setFooterHeight] = useState(0);
  const inner: ViewStyle = { width: '100%', maxWidth: !aside && narrow ? 680 : 1080, alignSelf: 'center', paddingHorizontal: wide ? space.xl : space.l };
  const top = insets.top + space.m + BAR + (wide ? space.xxl : 20);
  const dock = wide || inFlow ? 0 : BAR + space.l;
  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        style={{ flex: 1 }} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: top, paddingBottom: insets.bottom + space.xxl + dock + (footer ? footerHeight + space.l : 0) }}>
        <View style={[inner, wide && aside ? { flexDirection: 'row', gap: space.xxl, alignItems: 'flex-start' } : { gap: space.xl }]}>
          {aside ? <View style={wide ? ({ width: 340, position: 'sticky', top } as unknown as ViewStyle) : undefined}>{aside}</View> : null}
          <View {...mark({ stack: '' })} style={[{ gap: space.xl, minWidth: 0 }, wide && aside ? { flex: 1 } : null]}>{children}</View>
        </View>
      </ScrollView>
      {footer ? (
        <View
          pointerEvents="box-none" onLayout={(e) => setFooterHeight(e.nativeEvent.layout.height)}
          style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + space.m }}>
          <View style={[inner, { paddingHorizontal: space.m }]}>
            <LensBar style={{ borderRadius: wide ? 32 : 28, padding: space.m, paddingLeft: wide ? 20 : space.m }}>{footer}</LensBar>
          </View>
        </View>
      ) : null}
    </View>
  );
}
