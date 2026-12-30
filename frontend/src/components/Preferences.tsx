import { View } from 'react-native';

import { MODE } from '@/lib/format';
import type { Answers } from '@/lib/types';
import { space } from '@/theme';

import { Chip, Chips, Txt } from './ui';

export const NO_ANSWERS: Answers = { top: '', trade: '', work_mode: '', industries: [], tone: '' };
export const TONE: Record<Exclude<Answers['tone'], ''>, string> = { formal: 'Formal', warm: 'Hangat', brief: 'Singkat dan langsung' };

type Single = Exclude<keyof Answers, 'industries'>;
interface Option { value: string; label: string; hint: string }
export type Question = { short: string; title: string; why: string } & ({ key: Single; options: Option[] } | { key: 'industries'; options?: undefined });

/** Lima pertanyaan yang sama dipakai di sesi perkenalan dan di profil. */
export const QUESTIONS: Question[] = [
  {
    key: 'top', short: 'Prioritas', title: 'Apa yang paling penting di pekerjaan berikutnya?',
    why: 'Lowongan yang kuat di hal ini tampil lebih atas.',
    options: [
      { value: 'pay', label: 'Gaji', hint: 'Penghasilan setinggi mungkin' },
      { value: 'place', label: 'Lokasi dan cara kerja', hint: 'Dekat rumah, atau dari mana saja' },
      { value: 'growth', label: 'Perkembangan karier', hint: 'Belajar hal baru dan naik jenjang' },
      { value: 'balance', label: 'Keseimbangan hidup', hint: 'Waktu cukup di luar pekerjaan' },
      { value: 'field', label: 'Bidang perusahaan', hint: 'Bekerja di industri yang disukai' },
    ],
  },
  {
    key: 'trade', short: 'Lebih pilih', title: 'Kalau harus memilih salah satu?',
    why: 'Menentukan urutan saat dua lowongan sama-sama cocok.',
    options: [
      { value: 'pay', label: 'Gaji lebih tinggi', hint: 'Walau jam kerjanya lebih padat' },
      { value: 'balance', label: 'Pulang lebih cepat', hint: 'Walau gajinya sedikit lebih rendah' },
    ],
  },
  {
    key: 'work_mode', short: 'Cara kerja', title: 'Cara kerja yang paling nyaman?',
    why: 'Yang berbeda tetap tampil, hanya urutannya lebih bawah.',
    options: [
      { value: 'onsite', label: MODE.onsite, hint: 'Bertemu tim setiap hari' },
      { value: 'hybrid', label: MODE.hybrid, hint: 'Sebagian di kantor, sebagian di rumah' },
      { value: 'remote', label: MODE.remote, hint: 'Bekerja dari mana saja' },
    ],
  },
  { key: 'industries', short: 'Bidang', title: 'Bidang apa yang menarik?', why: 'Boleh lebih dari satu.' },
  {
    key: 'tone', short: 'Gaya surat', title: 'Seperti apa gaya surat lamaran Anda?',
    why: 'Agent menulis surat dengan gaya ini. Anda tetap bisa menyuntingnya.',
    options: [
      { value: 'formal', label: TONE.formal, hint: 'Baku dan resmi' },
      { value: 'warm', label: TONE.warm, hint: 'Sopan, tetapi terasa personal' },
      { value: 'brief', label: TONE.brief, hint: 'Langsung ke inti' },
    ],
  },
];

export function answered(q: Question, a: Answers): boolean {
  return a[q.key].length > 0;
}

export function answerText(q: Question, a: Answers): string {
  if (q.key === 'industries') return a.industries.length > 2 ? `${a.industries.slice(0, 2).join(', ')} +${a.industries.length - 2}` : a.industries.join(', ');
  return q.options.find((o) => o.value === a[q.key])?.label ?? '';
}

/** Menekan pilihan yang sama sekali lagi membatalkannya. */
export function choose(a: Answers, key: Single, value: string): Answers {
  return { ...a, [key]: a[key] === value ? '' : value };
}

export function Industries({ value, industries, onChange }: { value: Answers; industries: string[]; onChange: (a: Answers) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }} role="group" accessibilityLabel="Bidang yang menarik">
      {industries.map((name) => {
        const on = value.industries.includes(name);
        return <Chip key={name} role="checkbox" label={name} selected={on} onPress={() => onChange({ ...value, industries: on ? value.industries.filter((x) => x !== name) : [...value.industries, name] })} />;
      })}
    </View>
  );
}

/** Kelima pertanyaan sekaligus, untuk mengubah jawaban di profil. */
export function PreferenceForm({ value, industries, onChange }: { value: Answers; industries: string[]; onChange: (a: Answers) => void }) {
  return (
    <View style={{ gap: space.l }}>
      {QUESTIONS.map((q) => (q.key === 'industries' ? (
        <View key={q.key} style={{ gap: space.s }}>
          <Txt v="label">{q.title} {q.why}</Txt>
          <Industries value={value} industries={industries} onChange={onChange} />
        </View>
      ) : <Chips key={q.key} label={q.title} value={value[q.key] as string} options={q.options} onChange={(v) => onChange(choose(value, q.key, v))} />))}
    </View>
  );
}
