import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { ArrowLeft, ArrowRight, Check } from '@/components/icons';
import { KartuKarier } from '@/components/KartuKarier';
import { answered, answerText, choose, Industries, NO_ANSWERS, QUESTIONS } from '@/components/Preferences';
import { Button, focusRing, Loading, Page, Sheet, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { useScene } from '@/lib/scene';
import { useAction, useData, useStore } from '@/lib/store';
import type { Answers, Preferences } from '@/lib/types';
import { mark, radius, space, useTheme, useWide } from '@/theme';

/** Pilihan besar dengan penjelasan, supaya mudah ditekan di ponsel. */
function Option({ label, hint, selected, onPress }: { label: string; hint: string; selected: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="radio" accessibilityLabel={`${label}. ${hint}`} accessibilityState={{ checked: selected }} aria-checked={selected} onPress={onPress} {...mark({ chip: '' })}
      style={(s) => [{
        flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 64, paddingVertical: space.m, paddingHorizontal: space.l, borderRadius: radius.s, borderWidth: 1.5,
        borderColor: selected ? t.pen : (s as { hovered?: boolean }).hovered ? t.soft : t.line, backgroundColor: selected ? t.penWash : t.sunk,
      }, focusRing(t, (s as { focused?: boolean }).focused)]}>
      <View style={{ flex: 1 }}>
        <Txt v="strong">{label}</Txt>
        <Txt v="small" tone="soft">{hint}</Txt>
      </View>
      <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: selected ? t.pen : t.line, backgroundColor: selected ? t.pen : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {selected ? <Check size={15} color={t.onPen} /> : null}
      </View>
    </Pressable>
  );
}

function Questions({ prefs }: { prefs: Preferences }) {
  const t = useTheme();
  const wide = useWide();
  const router = useRouter();
  const { say, fail } = useStore();
  const { busy, run } = useAction();
  const [answers, setAnswers] = useState<Answers>(prefs.answers ?? NO_ANSWERS);
  // Sesi yang terputus dilanjutkan dari pertanyaan pertama yang belum dijawab.
  const [step, setStep] = useState(() => (prefs.onboarded ? 0 : Math.max(0, QUESTIONS.findIndex((q) => !answered(q, prefs.answers ?? NO_ANSWERS)))));
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const q = QUESTIONS[step];
  const count = QUESTIONS.filter((x) => answered(x, answers)).length;
  const last = step === QUESTIONS.length - 1;
  useScene(0.12 + count * 0.09);

  // Disimpan berurutan supaya ketukan cepat tidak menimpa jawaban yang lebih baru.
  const update = (next: Answers) => {
    setAnswers(next);
    queue.current = queue.current.then(() => api('PUT', '/preferences', { answers: next })).catch(fail);
  };
  const finish = () => run('finish', async () => {
    await queue.current;
    await api('PUT', '/preferences', count || prefs.answers ? { answers, onboarded: true } : { onboarded: true });
    if (count) say('Profil tersimpan', 'Jawaban bisa diubah kapan saja di Pengaturan.');
    if (router.canGoBack()) router.back();
    else router.replace('/');
  });

  return (
    <Page
      narrow
      aside={wide ? (
        <KartuKarier
          name="Profil Anda" title="Terisi dari jawaban Anda"
          lines={QUESTIONS.map((x) => ({ label: x.short, value: answerText(x, answers) || 'Belum dijawab' }))}
          stamps={count === QUESTIONS.length ? [{ label: 'Lengkap', tilt: -4 }] : []}
        />
      ) : undefined}
      footer={
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.s }}>
          {step ? <Button kind="plain" icon={ArrowLeft} label="Kembali" disabled={!!busy} onPress={() => setStep(step - 1)} /> : <View />}
          <Button
            kind={answered(q, answers) || last ? 'primary' : 'quiet'} icon={last ? Check : ArrowRight} busy={!!busy}
            label={last ? 'Selesai' : answered(q, answers) ? 'Lanjut' : 'Lewati pertanyaan ini'}
            onPress={last ? finish : () => setStep(step + 1)} />
        </View>}>
      <View style={{ gap: space.m }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.m, minHeight: 48 }}>
          <Txt v="label" tone="soft">Pertanyaan {step + 1} dari {QUESTIONS.length}</Txt>
          {last ? null : <Button kind="plain" label={prefs.onboarded ? 'Tutup' : 'Lewati semua'} disabled={!!busy} onPress={finish} />}
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }} aria-hidden>
          {QUESTIONS.map((x, i) => <View key={x.key} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i <= step ? t.pen : t.line }} />)}
        </View>
      </View>
      <View key={`${q.key}-title`} style={{ gap: space.s }} accessibilityLiveRegion="polite">
        <Txt v="title">{q.title}</Txt>
        <Txt tone="soft">{q.why}</Txt>
      </View>
      <Sheet key={q.key}>
        {q.key === 'industries' ? <Industries value={answers} industries={prefs.industries} onChange={update} /> : (
          <View style={{ gap: space.s }} accessibilityRole="radiogroup" accessibilityLabel={q.title}>
            {q.options.map((o) => <Option key={o.value} label={o.label} hint={o.hint} selected={answers[q.key] === o.value} onPress={() => update(choose(answers, q.key, o.value))} />)}
          </View>
        )}
      </Sheet>
    </Page>
  );
}

/** Sesi perkenalan pengguna baru: lima pertanyaan, satu per layar, langsung tersimpan di profil. */
export default function Onboarding() {
  const { data, error } = useData<Preferences>('/preferences');
  if (data) return <Questions prefs={data} />;
  return error ? <Page narrow><Sheet><Txt v="heading">Pertanyaan belum bisa dimuat</Txt><Txt tone="soft">{error.message}</Txt></Sheet></Page> : <Loading />;
}
