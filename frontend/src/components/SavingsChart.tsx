import { useState } from 'react';
import { type GestureResponderEvent, type LayoutChangeEvent, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { short } from '@/lib/format';
import type { Projection } from '@/lib/types';
import { font, space, useTheme } from '@/theme';

import { Txt } from './ui';

const HEIGHT = 220;
const PAD = { top: 12, right: 14, bottom: 28, left: 64 };

function niceStep(range: number): number {
  const raw = range / 4 || 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? raw;
}

/** Garis tabungan per tahun. Garis bantu mengikuti penunjuk dan menampilkan semua lowongan sekaligus. */
export function SavingsChart({ series }: { series: { name: string; projection: Projection }[] }) {
  const t = useTheme();
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const years = series[0].projection.points.length - 1;
  const values = series.flatMap((s) => s.projection.points.map((p) => p.savings));
  const step = niceStep(Math.max(...values, 0) - Math.min(...values, 0));
  const low = Math.floor(Math.min(...values, 0) / step) * step;
  const high = Math.max(Math.ceil(Math.max(...values, 0) / step) * step, low + step);
  const ticks = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step);
  const x = (year: number) => PAD.left + (year / years) * (width - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + (1 - (v - low) / (high - low)) * (HEIGHT - PAD.top - PAD.bottom);
  const shown = active ?? years;

  const point = (px: number) => {
    const year = Math.round(((px - PAD.left) / (width - PAD.left - PAD.right)) * years);
    setActive(Math.max(0, Math.min(years, year)));
  };
  const touch = (e: GestureResponderEvent) => point(e.nativeEvent.locationX);

  return (
    <View style={{ gap: space.m }}>
      <View style={{ gap: 6 }} accessibilityLiveRegion="polite">
        <Txt v="small" tone="soft">{shown === 0 ? 'Tabungan saat mulai' : `Tabungan di akhir tahun ke-${shown}`}</Txt>
        {series.map((s, i) => (
          <View key={s.projection.job_id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
            <View style={{ width: 16, height: 3, borderRadius: 2, backgroundColor: t.series[i] }} />
            <Txt v="strong">{short(s.projection.points[shown].savings)}</Txt>
            <Txt v="small" tone="soft" numberOfLines={1} style={{ flexShrink: 1 }}>{s.name}</Txt>
          </View>
        ))}
      </View>
      <View
        accessibilityRole="image"
        accessibilityLabel={`Grafik tabungan ${years} tahun. Angka lengkap ada di tabel perbandingan.`}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true}
        onResponderGrant={touch} onResponderMove={touch}
        onPointerMove={(e) => point(e.nativeEvent.offsetX)} onPointerLeave={() => setActive(null)}
        style={{ height: HEIGHT }}>
        {width > 0 ? (
          <View pointerEvents="none">
            <Svg width={width} height={HEIGHT}>
              {ticks.map((v) => (
                <Line key={v} x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke={v === 0 ? t.soft : t.line} strokeWidth={1} />
              ))}
              {active !== null ? <Line x1={x(active)} x2={x(active)} y1={PAD.top} y2={HEIGHT - PAD.bottom} stroke={t.soft} strokeWidth={1} /> : null}
              {series.map((s, i) => (
                <Path
                  key={s.projection.job_id} fill="none" stroke={t.series[i]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
                  d={s.projection.points.map((p, k) => `${k ? 'L' : 'M'}${x(p.year)} ${y(p.savings)}`).join('')}
                />
              ))}
              {series.map((s, i) => (
                <Circle key={s.projection.job_id} cx={x(shown)} cy={y(s.projection.points[shown].savings)} r={5} fill={t.series[i]} stroke={t.solid} strokeWidth={2} />
              ))}
            </Svg>
            {ticks.map((v) => (
              <Txt key={v} v="small" tone="soft" style={{ position: 'absolute', left: 0, width: PAD.left - 8, top: y(v) - 8, fontSize: 12, lineHeight: 16, textAlign: 'right' }}>{short(v)}</Txt>
            ))}
            {Array.from({ length: years + 1 }, (_, i) => (
              <Txt
                key={i} v="small" tone={i === active ? 'ink' : 'soft'}
                style={{ position: 'absolute', top: HEIGHT - 20, left: x(i) - 30, width: 60, textAlign: i === years ? 'right' : 'center', paddingRight: i === years ? 18 : 0, fontSize: 12, lineHeight: 16, fontFamily: i === active ? font.strong : font.body }}>
                {i === 0 ? 'Mulai' : `Th ${i}`}
              </Txt>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}
