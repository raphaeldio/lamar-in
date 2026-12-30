import Slider from '@react-native-community/slider';
import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Txt } from './ui';

export function Range({ label, value, min, max, step, show, onChange }: {
  label: string; value: number; min: number; max: number; step: number; show: (n: number) => string; onChange: (n: number) => void;
}) {
  const t = useTheme();
  return (
    <View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Txt v="label" tone="soft">{label}</Txt>
        <Txt v="label">{show(value)}</Txt>
      </View>
      <Slider
        accessibilityLabel={label} accessibilityValue={{ min, max, now: value, text: show(value) }}
        value={value} minimumValue={min} maximumValue={Math.max(max, value)} step={step}
        onValueChange={onChange} minimumTrackTintColor={t.pen} maximumTrackTintColor={t.line} thumbTintColor={t.pen}
        style={{ height: 36 }}
      />
    </View>
  );
}
