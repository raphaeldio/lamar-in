import { useRouter } from 'expo-router';
import { Check, ChevronDown, ChevronUp, Compass, ExternalLink, ListChecks, SlidersHorizontal } from '@/components/icons';
import { type ReactNode, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { ScoreRing } from '@/components/ScoreRing';
import { Banner, Button, focusRing, Glass, Meter, Page, Sheet, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { isReal, place, salary, SOURCE } from '@/lib/format';
import { useAction, useStore } from '@/lib/store';
import type { Query, Result, Session, Simulation } from '@/lib/types';
import { mark, radius, space, useTheme, useWide } from '@/theme';

import { PayOptions } from './Paywall';
import { QueryForm } from './Review';

const PARTS: [keyof Result['parts'], string, number][] = [
  ['skills', 'Keterampilan', 50], ['experience', 'Pengalaman', 25], ['credentials', 'Sertifikat', 15], ['preferences', 'Preferensi', 10],
];
const MAX_COMPARE = 3;

function JobCard({ result, selected, onToggle }: { result: Result; selected: boolean; onToggle: () => void }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const { job, score, parts, reasons, gaps, fit } = result;
  return (
    <Glass picked={selected} lift>
      <Pressable
        accessibilityRole="checkbox" accessibilityState={{ checked: selected }} aria-checked={selected}
        accessibilityLabel={`${job.title}, ${job.company}, kecocokan CV ${score} persen${fit?.score != null ? `, cocok untuk Anda ${fit.score} persen` : ''}`} onPress={onToggle}
        style={(s) => [{ flexDirection: 'row', gap: space.m, padding: space.l, borderRadius: radius.m }, focusRing(t, (s as { focused?: boolean }).focused)]}>
        <View style={{ width: 24, height: 24, marginTop: 1, borderRadius: 7, borderWidth: 2, borderColor: selected ? t.pen : t.soft, backgroundColor: selected ? t.pen : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
          {selected ? <Check size={16} strokeWidth={3} color={t.onPen} /> : null}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt v="heading" accessibilityRole="text" aria-level={undefined}>{job.title}</Txt>
          <Txt v="label">{job.company}</Txt>
          <Txt v="small" tone="soft">{place(job)}</Txt>
          <Txt v="small" tone="soft">{salary(job)}</Txt>
        </View>
        <ScoreRing score={score} fit={fit?.score} strong={result.strong} />
      </Pressable>
      {fit ? (
        <View style={{ marginHorizontal: space.l, padding: space.m, borderRadius: radius.s, backgroundColor: t.penWash, gap: 2 }}>
          <Txt v="label" tone="pen">{fit.score === null ? 'Data iklan belum cukup untuk menilai prioritas Anda' : `${fit.score}% cocok untuk Anda`}</Txt>
          {fit.reasons.map((r) => <Txt key={r} v="small">{r}</Txt>)}
          {fit.cautions.map((r) => <Txt key={r} v="small" tone="soft">Perhatikan: {r}</Txt>)}
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open} accessibilityLabel={`Alasan skor ${job.title}`} onPress={() => setOpen(!open)}
        style={(s) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingLeft: 52, paddingRight: space.l, borderRadius: radius.s }, focusRing(t, (s as { focused?: boolean }).focused)]}>
        <Txt v="label" tone="pen">{open ? 'Tutup alasan' : 'Lihat alasan'}</Txt>
        {open ? <ChevronUp size={16} color={t.pen} /> : <ChevronDown size={16} color={t.pen} />}
      </Pressable>
      {open ? (
        <View style={{ paddingHorizontal: space.l, paddingBottom: space.l, gap: space.l }}>
          <View style={{ gap: space.s }}>
            {PARTS.map(([key, label, max]) => (
              <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
                <Txt v="small" tone="soft" style={{ width: 96 }}>{label}</Txt>
                <View style={{ flex: 1 }}><Meter value={parts[key] / max} /></View>
                <Txt v="small" style={{ width: 62, textAlign: 'right' }}>{Math.round(parts[key])} / {max}</Txt>
              </View>
            ))}
          </View>
          {fit ? (
            <View style={{ gap: 2 }}>
              <Txt v="label">Menurut prioritas Anda</Txt>
              {fit.parts.map((p) => (
                <View key={p.label} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.m }}>
                  <Txt v="small" tone="soft" style={{ flexShrink: 1 }}>{p.label}, bobot {p.weight}%</Txt>
                  <Txt v="small" tone={p.value === null ? 'soft' : 'ink'}>{p.value === null ? 'Tidak diketahui' : `${p.value} / 100`}</Txt>
                </View>
              ))}
            </View>
          ) : null}
          {reasons.length ? <View style={{ gap: 2 }}><Txt v="label" tone="good">Yang cocok</Txt>{reasons.map((r) => <Txt key={r} v="small">{r}</Txt>)}</View> : null}
          {gaps.length ? <View style={{ gap: 2 }}><Txt v="label" tone="stamp">Yang kurang</Txt>{gaps.map((g) => <Txt key={g} v="small">{g}</Txt>)}</View> : null}
          {!job.email ? <Txt v="small" tone="soft">Perusahaan ini hanya menerima lamaran lewat situsnya. Agent menyiapkan suratnya, Anda yang mengirim.</Txt> : null}
          {isReal(job) ? <Button kind="plain" icon={ExternalLink} label={`Lihat iklan asli di ${SOURCE[job.source] ?? job.source}`} onPress={() => Linking.openURL(job.url)} style={{ alignSelf: 'flex-start', marginLeft: -space.s }} /> : null}
        </View>
      ) : null}
    </Glass>
  );
}

export function Results({ session, aside }: { session: Session; aside: ReactNode }) {
  const wide = useWide();
  const router = useRouter();
  const { me } = useStore();
  const { busy, run } = useAction();
  const results = session.results ?? [];
  const strong = results.filter((r) => r.strong);
  const near = results.filter((r) => !r.strong);
  const limit = me?.limits.free_apply ?? 5;
  const threshold = me?.limits.threshold ?? 90;
  const [picked, setPicked] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState<Query>(session.query!);
  const [wantSimulator, setWantSimulator] = useState(false);
  const personal = results.some((r) => r.fit);
  const showNear = strong.length < 5 && near.length > 0;

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const all = strong.length > 0 && strong.every((r) => picked.includes(r.job.id));
  const answer = (value: object) => api('POST', `/sessions/${session.id}/resume`, { step: 'select_jobs', value });

  const simulate = () => {
    if (!session.entitled.simulator) return setWantSimulator(true);
    run('simulate', async () => {
      const sim = await api<Simulation>('POST', '/simulations', { session_id: session.id, job_ids: picked });
      router.push({ pathname: '/simulator', params: { id: sim.id } });
    });
  };
  const locked = picked.length > limit && !session.entitled.apply_all;
  const card = (r: Result) => <JobCard key={r.job.id} result={r} selected={picked.includes(r.job.id)} onToggle={() => toggle(r.job.id)} />;

  return (
    <Page aside={aside} footer={
      <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'stretch', gap: space.s }}>
        <View style={{ flex: wide ? 1 : undefined }} accessibilityLiveRegion="polite">
          <Txt v="strong">{picked.length ? `${picked.length} lowongan dipilih` : 'Pilih lowongan untuk dilamar'}</Txt>
          <Txt v="small" tone="soft">
            {me?.all_free ? 'Semua fitur gratis selama uji coba' : session.entitled.apply_all ? 'Apply semua sudah aktif' : locked ? `Lebih dari ${limit} memerlukan Apply semua` : `Gratis sampai ${limit} lowongan`}
          </Txt>
        </View>
        <View style={{ flexDirection: 'row', gap: space.s }}>
          <Button kind="quiet" icon={Compass} label="Simulasikan" hint={`Simulasikan kehidupan, maksimal ${MAX_COMPARE} lowongan`} busy={busy === 'simulate'} disabled={!picked.length || picked.length > MAX_COMPARE || !!busy} onPress={simulate} style={{ flex: wide ? undefined : 1 }} />
          <Button label="Tulis lamaran" busy={busy === 'select'} disabled={!picked.length || !!busy} onPress={() => run('select', () => answer({ action: 'select', job_ids: picked }))} style={{ flex: wide ? undefined : 1 }} />
        </View>
      </View>}>
      <View style={{ gap: space.m }}>
        <Txt v="title">{strong.length ? `${strong.length} lowongan cocok ${threshold}% ke atas` : `Belum ada yang mencapai ${threshold}%`}</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          {strong.length ? (
            <Button kind="quiet" icon={Check} label={all ? 'Batalkan pilihan' : `Pilih semua (${strong.length})`} onPress={() => setPicked(all ? [] : strong.map((r) => r.job.id))} />
          ) : null}
          <Button kind="plain" icon={SlidersHorizontal} label={editing ? 'Tutup pencarian' : 'Ubah pencarian'} onPress={() => setEditing(!editing)} />
          <Button kind="plain" icon={ListChecks} label={personal ? 'Prioritas saya' : 'Sesuaikan dengan saya'} onPress={() => router.push('/tentang-saya')} />
        </View>
        {personal ? <Txt v="small" tone="soft">Diurutkan menurut prioritas Anda. Cincin luar: kecocokan CV. Cincin dalam: cocok untuk Anda.</Txt> : null}
      </View>
      {editing ? (
        <Sheet>
          <QueryForm value={query} onChange={setQuery} />
          <Button label="Cari ulang" busy={busy === 'search'} disabled={query.title.trim().length < 2 || !!busy} onPress={() => run('search', () => answer({ action: 'search', query: { ...query, title: query.title.trim() } }))} style={{ alignSelf: 'flex-start' }} />
        </Sheet>
      ) : null}
      {wantSimulator && !session.entitled.simulator ? (
        <Sheet>
          <Txt v="heading">Coba hidupnya sebelum melamar</Txt>
          <Txt tone="soft">Bandingkan tabungan, waktu luang, dan stres sampai 3 lowongan, lalu jalani ceritanya dan lihat akibat keputusan Anda.</Txt>
          <PayOptions sessionId={session.id} products={['simulator', 'bundle']} onPaid={() => setWantSimulator(false)} />
        </Sheet>
      ) : null}
      {picked.length > MAX_COMPARE && session.entitled.simulator ? <Banner>{`Simulator membandingkan maksimal ${MAX_COMPARE} lowongan sekaligus.`}</Banner> : null}
      {results.some((r) => isReal(r.job)) ? <Banner>Lowongan asli dari situs karier perusahaan. Agent menulis suratnya, lalu Anda mengirimnya lewat formulir perusahaan.</Banner> : null}
      {results.length === 0 ? (
        <Sheet><Txt v="heading">Tidak ada lowongan untuk pencarian ini</Txt><Txt tone="soft">Coba nama posisi yang lebih umum atau pilih kota lain.</Txt></Sheet>
      ) : null}
      {strong.length ? <View {...mark({ list: '' })} style={{ gap: space.m }}>{strong.map(card)}</View> : null}
      {showNear ? (
        <View {...mark({ list: '' })} style={{ gap: space.m }}>
          <View>
            <Txt v="heading">Hampir cocok</Txt>
            <Txt v="small" tone="soft">Di bawah {threshold}%. Buka alasannya untuk melihat apa yang kurang.</Txt>
          </View>
          {near.slice(0, 8).map(card)}
        </View>
      ) : null}
    </Page>
  );
}
