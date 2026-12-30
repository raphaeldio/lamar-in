import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { font, mark, useTheme } from '@/theme';

import { Txt } from './ui';

const SIZE = 78;
const ring = (r: number, value: number) => {
  const around = 2 * Math.PI * r;
  return { r, cx: SIZE / 2, cy: SIZE / 2, fill: 'none', strokeWidth: 4.5, strokeLinecap: 'round' as const, strokeDasharray: `${around} 240`, strokeDashoffset: around * (1 - value / 100) };
};

/** Cincin luar: kecocokan CV. Cincin dalam: kecocokan dengan prioritas pengguna, bila diketahui. */
export function ScoreRing({ score, fit, strong }: { score: number; fit?: number | null; strong: boolean }) {
  const t = useTheme();
  const main = strong ? t.good : t.soft;
  return (
    <View style={{ width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' }}>
      <View {...mark({ ring: '' })} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Svg width={SIZE} height={SIZE}>
          <Circle cx={SIZE / 2} cy={SIZE / 2} r={36} fill="none" stroke={t.line} strokeWidth={4.5} />
          <Circle {...ring(36, score)} stroke={main} />
          {fit != null ? <Circle cx={SIZE / 2} cy={SIZE / 2} r={29} fill="none" stroke={t.line} strokeWidth={4.5} /> : null}
          {fit != null ? <Circle {...ring(29, fit)} stroke={t.pen} /> : null}
        </Svg>
      </View>
      <Txt accessibilityRole="text" style={{ fontFamily: font.display, fontSize: fit != null ? 17 : 21, lineHeight: 24, letterSpacing: -0.5, color: strong ? t.good : t.ink }}>{score}%</Txt>
    </View>
  );
}
