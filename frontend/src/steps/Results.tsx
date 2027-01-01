import { useRouter } from 'expo-router';
import { Check, ChevronDown, ChevronUp, Compass, ExternalLink, ListChecks, Plus, Search, SlidersHorizontal, X } from '@/components/icons';
import { type ReactNode, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { ScoreRing } from '@/components/ScoreRing';
import { Banner, Button, Field, focusRing, Glass, Meter, Page, Sheet, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { isOwn, isReal, place, salary, SOURCE } from '@/lib/format';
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
          {isOwn(job) && job.email ? <Txt v="small" tone="pen">Dikirim ke {job.email}</Txt> : null}
        </View>
        <ScoreRing score={score} fit={fit?.score} strong={result.strong} />
      </Pressable>
      {job.asks_fee ? (
        <View style={{ marginHorizontal: space.l, marginBottom: fit ? space.s : 0 }}>
          <Banner tone="stamp">Iklan ini menyebut biaya atau transfer. Lowongan resmi tidak meminta uang dari pelamar, jadi periksa dulu sebelum mengirim CV.</Banner>
        </View>
      ) : null}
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
          {isOwn(job) && job.url ? <Button kind="plain" icon={ExternalLink} label="Buka tautan di iklan" onPress={() => Linking.openURL(job.url)} style={{ alignSelf: 'flex-start', marginLeft: -space.s }} /> : null}
        </View>
      ) : null}
    </Glass>
  );
}

/** Menempel iklan dari luar, misalnya Instagram atau Telegram. Agent membaca dan menilainya seperti lowongan lain. */
function AddJob({ sessionId, onAdded }: { sessionId: string; onAdded: (jobId: string) => void }) {
  const { busy, run } = useAction();
  const { say } = useStore();
  const [text, setText] = useState('');
  const add = () => run('add', async () => {
    const { job_id } = await api<{ job_id: string }>('POST', `/sessions/${sessionId}/jobs`, { text: text.trim() });
    onAdded(job_id);
    say('Lowongan ditambahkan', 'Sudah dinilai dan dipilih untuk dilamar.');
  });
  return (
    <Sheet>
      <Txt v="heading">Tambah lowongan sendiri</Txt>
      <Txt tone="soft">Tempel teks iklan dari Instagram, Telegram, atau grup WhatsApp. Sertakan alamat email HR supaya Agent bisa mengirim lamarannya dan memantau balasannya.</Txt>
      <Field label="Teks iklan" value={text} onChangeText={setText} placeholder={'Dicari: Data Analyst di Jakarta\nMenguasai SQL dan Excel\nKirim CV ke hr@perusahaan.com'} maxLength={6000} multiline editable={!busy} style={{ minHeight: 160, textAlignVertical: 'top' }} />
      <Button icon={Plus} label={busy ? 'Membaca iklan' : 'Baca dan nilai'} busy={!!busy} disabled={text.trim().length < 30 || !!busy} onPress={add} style={{ alignSelf: 'flex-start' }} />
    </Sheet>
  );
}

export function Results({ session, aside }: { session: Session; aside: ReactNode }) {
  const wide = useWide();
  const router = useRouter();
  const { me } = useStore();
  const { busy, run } = useAction();
  const results = session.results ?? [];
  const own = results.filter((r) => isOwn(r.job));
  const strong = results.filter((r) => r.strong && !isOwn(r.job));
  const near = results.filter((r) => !r.strong && !isOwn(r.job));
  const matched = results.filter((r) => r.strong).length;
  const limit = me?.limits.free_apply ?? 5;
  const threshold = me?.limits.threshold ?? 90;
  const [picked, setPicked] = useState<string[]>(session.preselected);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState<Query>(session.query!);
  const [wantSimulator, setWantSimulator] = useState(false);
  const personal = results.some((r) => r.fit);
  const showNear = strong.length < 5 && near.length > 0;

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const all = strong.length > 0 && strong.every((r) => picked.includes(r.job.id));
  const answer = (value: object) => api('POST', `/sessions/${session.id}/resume`, { step: 'select_jobs', value });

  const search = (q: Query) => run('search', () => answer({ action: 'search', query: { ...q, title: q.title.trim() } }));
  // Simulator membandingkan paling banyak tiga; sisanya tetap terpilih untuk dilamar.
  const compared = results.filter((r) => picked.includes(r.job.id)).slice(0, MAX_COMPARE).map((r) => r.job.id);

  const simulate = () => {
    if (!session.entitled.simulator) return setWantSimulator(true);
    run('simulate', async () => {
      const sim = await api<Simulation>('POST', '/simulations', { session_id: session.id, job_ids: compared });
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
        <Button label={picked.length ? `Tulis ${picked.length} lamaran` : 'Tulis lamaran'} busy={busy === 'select'} disabled={!picked.length || !!busy} onPress={() => run('select', () => answer({ action: 'select', job_ids: picked }))} />
      </View>}>
      <View style={{ gap: space.m }}>
        <Txt v="title">{matched ? `${matched} lowongan cocok ${threshold}% ke atas` : `Belum ada yang mencapai ${threshold}%`}</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          {strong.length ? (
            <Button kind="quiet" icon={Check} label={all ? 'Batalkan pilihan' : `Pilih semua (${strong.length})`} onPress={() => setPicked((p) => [...p.filter((id) => !strong.some((r) => r.job.id === id)), ...(all ? [] : strong.map((r) => r.job.id))])} />
          ) : null}
          <Button kind="quiet" icon={adding ? X : Plus} label={adding ? 'Tutup iklan' : 'Tambah lowongan sendiri'} onPress={() => setAdding(!adding)} />
          <Button kind="plain" icon={SlidersHorizontal} label={editing ? 'Tutup pencarian' : 'Ubah pencarian'} onPress={() => setEditing(!editing)} />
          <Button kind="plain" icon={ListChecks} label={personal ? 'Prioritas saya' : 'Sesuaikan dengan saya'} onPress={() => router.push('/tentang-saya')} />
        </View>
        {personal ? <Txt v="small" tone="soft">Diurutkan menurut prioritas Anda. Cincin luar: kecocokan CV. Cincin dalam: cocok untuk Anda.</Txt> : null}
      </View>
      {adding ? <AddJob sessionId={session.id} onAdded={(id) => { setPicked((p) => [...p, id]); setAdding(false); }} /> : null}
      {editing ? (
        <Sheet>
          <QueryForm value={query} onChange={setQuery} />
          <Button label="Cari ulang" busy={busy === 'search'} disabled={query.title.trim().length < 2 || !!busy} onPress={() => search(query)} style={{ alignSelf: 'flex-start' }} />
        </Sheet>
      ) : null}
      {wantSimulator && !session.entitled.simulator ? (
        <Sheet>
          <Txt v="heading">Coba hidupnya sebelum melamar</Txt>
          <Txt tone="soft">Bandingkan tabungan, waktu luang, dan stres sampai 3 lowongan, lalu jalani ceritanya dan lihat akibat keputusan Anda.</Txt>
          <PayOptions sessionId={session.id} products={['simulator', 'bundle']} onPaid={() => setWantSimulator(false)} />
        </Sheet>
      ) : null}
      {results.some((r) => isReal(r.job)) ? <Banner>Lowongan asli dari situs karier perusahaan. Agent menulis suratnya, lalu Anda mengirimnya lewat formulir perusahaan. Punya iklan dengan email HR? Tambahkan sendiri supaya bisa dikirim langsung.</Banner> : null}
      {own.length ? (
        <View {...mark({ list: '' })} style={{ gap: space.m }}>
          <Txt v="heading">Iklan dari Anda</Txt>
          {own.map(card)}
        </View>
      ) : null}
      {strong.length === 0 ? (
        <Sheet>
          <Txt v="heading">{near.length ? 'Coba posisi yang lebih dekat dengan CV Anda' : 'Tidak ada lowongan untuk pencarian ini'}</Txt>
          <Txt tone="soft">{session.suggestions.length ? 'Disarankan dari pengalaman dan keterampilan Anda. Tekan untuk langsung mencari.' : 'Coba nama posisi yang lebih umum atau pilih kota lain.'}</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
            {session.suggestions.map((title) => <Button key={title} kind="quiet" icon={Search} label={title} hint={`Cari ${title}`} disabled={!!busy} onPress={() => search({ ...session.query!, title })} />)}
          </View>
        </Sheet>
      ) : null}
      {picked.length && !wantSimulator ? (
        <Sheet style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
          <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 260 }}>
            <Txt v="strong">{picked.length === 1 ? 'Seperti apa hidup Anda di pekerjaan ini?' : 'Masih ragu pilih yang mana?'}</Txt>
            <Txt v="small" tone="soft">Lihat tabungan, waktu luang, dan stres Anda beberapa tahun ke depan.</Txt>
          </View>
          <Button kind="quiet" icon={Compass} label={compared.length === 1 ? 'Simulasikan' : picked.length > MAX_COMPARE ? `Bandingkan ${MAX_COMPARE} teratas` : `Bandingkan ${compared.length} lowongan`} busy={busy === 'simulate'} disabled={!!busy} onPress={simulate} />
        </Sheet>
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
