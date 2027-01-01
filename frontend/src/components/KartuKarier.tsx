import { useEffect } from 'react';
import { Platform, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { font, mark, radius, space, useTheme } from '@/theme';

import { Txt } from './ui';

export interface Stamp { label: string; tilt?: number }

interface Props {
  number?: string; name?: string; title?: string; lines?: { label: string; value: string }[]; stamps?: Stamp[]; compact?: boolean;
}

/** Cap jatuh ke kartu saat sebuah tahap selesai. Reanimated mengikuti pengaturan kurangi gerakan. */
function StampMark({ label, tilt = -6, index }: Stamp & { index: number }) {
  const t = useTheme();
  const drop = useSharedValue(0);
  useEffect(() => {
    drop.value = withDelay(index * 110, withTiming(1, { duration: 260, easing: Easing.out(Easing.back(1.6)) }));
  }, [drop, index]);
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, drop.value * 1.4),
    transform: [{ rotate: `${tilt}deg` }, { scale: 1.7 - drop.value * 0.7 }],
  }));
  return (
    <Animated.View style={[{ borderWidth: 2, borderColor: t.cardStamp, borderRadius: 6, paddingHorizontal: 9, paddingVertical: 3 }, style]}>
      <Txt v="label" style={{ color: t.cardStamp, fontFamily: font.display, fontSize: 15 }}>{label}</Txt>
    </Animated.View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: space.m, borderBottomWidth: 1, borderColor: t.cardLine, paddingVertical: 6, minHeight: 33 }}>
      <Txt v="small" tone="cardSoft" style={{ width: 104 }}>{label}</Txt>
      <Txt v="label" tone="cardInk" style={{ flex: 1, lineHeight: 20 }}>{value}</Txt>
    </View>
  );
}

/**
 * Elemen khas aplikasi: kartu kaca oranye pencari kerja yang terisi dari dokumen pengguna
 * dan menerima cap setiap kali agent menyelesaikan satu tahap.
 */
export function KartuKarier({ number, name, title, lines = [], stamps = [], compact }: Props) {
  const t = useTheme();
  return (
    <View accessibilityLabel="Kartu Karier" {...mark({ glass: 'card', tilt: '' })} style={[{ borderRadius: radius.m, padding: compact ? space.l : space.xl, gap: space.m }, Platform.OS === 'web' ? null : { backgroundColor: t.card }]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.s }}>
        <Txt v="label" tone="cardInk" style={{ fontFamily: font.display, fontSize: 15 }}>Kartu Karier</Txt>
        {number ? <Txt v="small" tone="cardSoft">No. {number}</Txt> : null}
      </View>
      <View>
        <Txt v="title" tone="cardInk" accessibilityRole="text" aria-level={undefined} style={compact ? { fontSize: 22, lineHeight: 26 } : undefined}>
          {name || 'Nama Anda'}
        </Txt>
        {title ? <Txt tone="cardSoft">{title}</Txt> : null}
      </View>
      {lines.length ? <View>{lines.map((l) => <Row key={l.label} {...l} />)}</View> : null}
      {stamps.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.m, paddingTop: space.xs, minHeight: 36 }}>
          {stamps.map((s, i) => <StampMark key={s.label} index={i} {...s} />)}
        </View>
      ) : null}
    </View>
  );
}
