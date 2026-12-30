import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { ArrowLeft, Trash2 } from '@/components/icons';
import { NO_ANSWERS, PreferenceForm, TONE } from '@/components/Preferences';
import { Banner, Button, focusRing, Loading, Meter, Page, Sheet, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { when } from '@/lib/format';
import { useScene } from '@/lib/scene';
import { useAction, useData, useStore } from '@/lib/store';
import type { Answers, Preferences } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

function origin(w: Preferences['weights'][number]): string {
  const moved = w.shift > 0 ? 'naik karena kebiasaan Anda' : w.shift < 0 ? 'turun karena kebiasaan Anda' : '';
  return [w.answered ? 'dari jawaban Anda' : '', moved].filter(Boolean).join(', ') || 'bobot awal';
}

export default function AboutMe() {
  const t = useTheme();
  const router = useRouter();
  const { say } = useStore();
  const { busy, run } = useAction();
  const { data: p, error } = useData<Preferences>('/preferences');
  const [edits, setEdits] = useState<Answers | null>(null);
  const [confirming, setConfirming] = useState(false);
  useScene(0.45);

  if (!p) return error ? <Page narrow><Txt v="title">Tentang Anda</Txt><Txt tone="soft">{error.message}</Txt></Page> : <Loading />;
  const widest = Math.max(...p.weights.map((w) => w.share));

  return (
    <Page narrow>
      <View style={{ gap: space.s }}>
        <Button kind="plain" icon={ArrowLeft} label="Kembali" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={{ alignSelf: 'flex-start', marginLeft: -space.s }} />
        <Txt v="title">Yang saya pelajari tentang Anda</Txt>
        <Txt tone="soft">Dipakai untuk mengurutkan lowongan dan menulis surat. Skor kecocokan dengan CV tidak ikut berubah.</Txt>
      </View>

      {!p.enabled ? <Banner>Personalisasi mati. Lowongan diurutkan menurut kecocokan CV saja, dan tidak ada kebiasaan baru yang dicatat.</Banner> : null}

      <Sheet>
        <Txt v="heading">Prioritas Anda</Txt>
        {!p.active && p.enabled ? <Txt tone="soft">Belum ada yang diketahui, jadi semua prioritas masih sama. Jawab pertanyaan di bawah atau mulai memilih lowongan.</Txt> : null}
        {p.weights.map((w) => (
          <View key={w.key} style={{ gap: 4, opacity: p.enabled ? 1 : 0.5 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.m }}>
              <Txt v="label">{w.label}</Txt>
              <Txt v="label">{w.share}%</Txt>
            </View>
            <Meter value={w.share / widest} />
            <Txt v="small" tone="soft">{origin(w)}</Txt>
          </View>
        ))}
        {p.tone.value ? <Txt v="small" tone="soft">Gaya surat: {TONE[p.tone.value]}, {p.tone.source === 'answer' ? 'dari jawaban Anda' : 'dari cara Anda menyunting surat'}.</Txt> : null}
      </Sheet>

      <Sheet style={{ gap: space.l }}>
        <Txt v="heading">Jawaban Anda</Txt>
        <PreferenceForm value={edits ?? p.answers ?? NO_ANSWERS} industries={p.industries} onChange={setEdits} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
        <Button label="Simpan jawaban" disabled={!edits || !!busy} busy={busy === 'save'} onPress={() => run('save', async () => {
          await api('PUT', '/preferences', { answers: edits });
          setEdits(null);
          say('Jawaban disimpan', 'Hasil pencarian yang terbuka ikut diurutkan ulang.');
        })} />
        <Button kind="plain" label="Jawab satu per satu" disabled={!!busy} onPress={() => router.push('/kenalan')} />
        </View>
      </Sheet>

      <Sheet>
        <Txt v="heading">Dari kebiasaan Anda</Txt>
        <Txt tone="soft">Satu kejadian hanya menggeser sedikit. Hapus yang tidak sesuai.</Txt>
        {p.signals.length ? p.signals.map((s) => (
          <View key={s.id} style={{ flexDirection: 'row', gap: space.s, alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Txt v="small">{s.note}</Txt>
              <Txt v="small" tone="soft">{when(s.created)}</Txt>
            </View>
            <Pressable
              accessibilityRole="button" accessibilityLabel={`Hapus: ${s.note}`} disabled={!!busy} onPress={() => run(s.id, () => api('DELETE', `/preferences/signals/${s.id}`))}
              style={(x) => [{ padding: 13, borderRadius: radius.pill }, focusRing(t, (x as { focused?: boolean }).focused)]}>
              <Trash2 size={18} color={t.soft} />
            </Pressable>
          </View>
        )) : <Txt v="small" tone="soft">Belum ada. Aplikasi belajar saat Anda memilih lowongan, menyunting surat, atau mengambil keputusan di simulator.</Txt>}
      </Sheet>

      <Sheet>
        <Txt v="heading">Kendali</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          <Button kind="quiet" label={p.enabled ? 'Matikan personalisasi' : 'Nyalakan personalisasi'} busy={busy === 'toggle'} disabled={!!busy} onPress={() => run('toggle', () => api('PUT', '/preferences', { enabled: !p.enabled }))} />
          {confirming ? (
            <>
              <Button kind="danger" label="Ya, hapus semuanya" busy={busy === 'reset'} disabled={!!busy} onPress={() => run('reset', async () => {
                await api('DELETE', '/preferences');
                setEdits(null);
                setConfirming(false);
                say('Jawaban dan kebiasaan dihapus');
              })} />
              <Button kind="plain" label="Batal" onPress={() => setConfirming(false)} />
            </>
          ) : <Button kind="danger" label="Mulai dari nol" disabled={!!busy || (!p.answers && !p.signals.length)} onPress={() => setConfirming(true)} />}
        </View>
      </Sheet>
    </Page>
  );
}
