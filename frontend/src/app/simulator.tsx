import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, BookOpen, RotateCcw } from '@/components/icons';
import { type ReactNode, useEffect, useState } from 'react';
import { Pressable, View, type ViewStyle } from 'react-native';

import { Range } from '@/components/Range';
import { SavingsChart } from '@/components/SavingsChart';
import { Banner, Button, Chip, focusRing, Loading, Page, Sheet, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { number, short } from '@/lib/format';
import { useAction, useData, useStore } from '@/lib/store';
import type { Common, Effects, Projection, Scenario, Simulation } from '@/lib/types';
import { useScene } from '@/lib/scene';
import { BAR, radius, space, useTheme, useWide } from '@/theme';

const ROWS: { label: string; show: (p: Projection) => string }[] = [
  { label: 'Tabungan akhir', show: (p) => short(p.points[p.points.length - 1].savings) },
  { label: 'Sisa per bulan', show: (p) => short(p.monthly_left) },
  { label: 'Waktu luang per minggu', show: (p) => `${number(p.free_hours)} jam` },
  { label: 'Perjalanan per bulan', show: (p) => `${number(p.commute_hours_month)} jam` },
  { label: 'Tingkat stres', show: (p) => `${p.stress} dari 100` },
  { label: 'Laju karier', show: (p) => `${p.career} dari 100` },
];

function effectText(e: Effects): string {
  const sign = (n: number) => (n > 0 ? '+' : '');
  return [
    e.savings ? `tabungan ${sign(e.savings)}${short(e.savings)}` : '', e.income_pct ? `gaji ${sign(e.income_pct)}${number(e.income_pct)}%` : '',
    e.free_hours ? `waktu luang ${sign(e.free_hours)}${number(e.free_hours)} jam` : '', e.stress ? `stres ${sign(e.stress)}${number(e.stress)}` : '',
    e.career ? `karier ${sign(e.career)}${number(e.career)}` : '',
  ].filter(Boolean).join(', ');
}

function Compare({ names, projections }: { names: string[]; projections: Projection[] }) {
  const t = useTheme();
  return (
    <View role="table" accessibilityLabel="Perbandingan lowongan">
      <View role="row" style={{ flexDirection: 'row', gap: space.s, paddingBottom: space.s }}>
        <View role="columnheader" style={{ flex: 1 }}><Txt v="small" tone="soft">Di tahun terakhir</Txt></View>
        {names.map((n, i) => (
          <View key={n} role="columnheader" style={{ flex: 1, gap: 4 }}>
            <View style={{ width: 16, height: 3, borderRadius: 2, backgroundColor: t.series[i] }} />
            <Txt v="label">{n}</Txt>
          </View>
        ))}
      </View>
      {ROWS.map((r) => (
        <View key={r.label} role="row" style={{ flexDirection: 'row', gap: space.s, paddingVertical: 10, borderTopWidth: 1, borderColor: t.line }}>
          <View role="rowheader" style={{ flex: 1 }}><Txt v="small" tone="soft">{r.label}</Txt></View>
          {projections.map((p) => <View key={p.job_id} role="cell" style={{ flex: 1 }}><Txt v="label">{r.show(p)}</Txt></View>)}
        </View>
      ))}
    </View>
  );
}

function Story({ sim, names, onChange }: { sim: Simulation; names: string[]; onChange: (s: Simulation) => void }) {
  const t = useTheme();
  const { busy, run } = useAction();
  const story = sim.story;
  const base = `/simulations/${sim.id}`;
  const start = (job_id: string) => run(job_id, async () => onChange(await api('POST', `${base}/story`, { job_id })));
  const chooser = (label: (n: string) => string) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
      {sim.jobs.map((j) => <Button key={j.id} kind="quiet" icon={story ? RotateCcw : BookOpen} label={label(names[sim.scenarios.findIndex((s) => s.job_id === j.id)])} busy={busy === j.id} disabled={!!busy} onPress={() => start(j.id)} />)}
    </View>
  );
  if (!story || !story.chapters.length) {
    return (
      <Sheet>
        <Txt v="heading">Jalani ceritanya</Txt>
        <Txt tone="soft">Empat babak, tiga pilihan di tiap babak. Keputusan Anda mengubah tabungan, waktu, dan karier di akhir cerita.</Txt>
        {chooser((n) => `Mulai di ${n}`)}
      </Sheet>
    );
  }
  const job = sim.jobs.find((j) => j.id === story.job_id);
  const plain = sim.projections.find((p) => p.job_id === story.job_id)!;
  return (
    <View style={{ gap: space.m }}>
      <Txt v="heading">Cerita Anda di {job?.company}</Txt>
      {story.chapters.map((c, i) => {
        const current = i === story.chapters.length - 1 && !story.finished;
        return (
          <Sheet key={i} style={{ padding: space.xl, gap: space.l }}>
            <View style={{ gap: space.s }}>
              <Txt v="heading" aria-level={3}>{c.title}</Txt>
              <Txt>{c.text}</Txt>
            </View>
            {c.choices.length ? (
              <View style={{ gap: space.s }}>
                {c.choices.map((o, k) => {
                  const on = c.picked === k;
                  const choosing = busy === `choice-${k}` && current;
                  if (c.picked !== null && !on) return null;
                  return (
                    <Pressable
                      key={o.label} accessibilityRole="button" disabled={(!current || !!busy) && !(on && current)} accessibilityState={{ selected: on, busy: choosing }}
                      onPress={() => run(`choice-${k}`, async () => onChange(await api('POST', `${base}/choose`, { chapter: i, choice: k })))}
                      style={(s) => [{
                        padding: 14, borderRadius: radius.s, borderWidth: 1.5, borderColor: on || choosing ? t.pen : t.line,
                        backgroundColor: on || choosing || (s as { hovered?: boolean }).hovered ? t.penWash : 'transparent', opacity: busy && !choosing && !on ? 0.5 : 1,
                      }, focusRing(t, (s as { focused?: boolean }).focused)]}>
                      <Txt v="strong">{o.label}</Txt>
                      {on ? <Txt v="small" tone="soft">Akibatnya: {effectText(o.effects) || 'tidak ada perubahan'}</Txt> : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </Sheet>
        );
      })}
      {story.finished ? (
        <Sheet>
          <Txt v="heading" aria-level={3}>Akibat pilihan Anda</Txt>
          <Compare names={['Tanpa cerita', 'Dengan pilihan Anda']} projections={[plain, { ...story.outlook, job_id: 'story' }]} />
          {chooser((n) => `Ulangi di ${n}`)}
        </Sheet>
      ) : null}
    </View>
  );
}

function Simulator({ initial }: { initial: Simulation }) {
  const wide = useWide();
  const router = useRouter();
  const { fail } = useStore();
  const [sim, setSim] = useState(initial);
  const [scenarios, setScenarios] = useState(initial.scenarios);
  const [common, setCommon] = useState(initial.common);
  const [focus, setFocus] = useState(0);
  useScene(0.68);

  // Server yang menghitung. Jawaban lama dibuang bila pengguna sudah menggeser lagi.
  useEffect(() => {
    if (scenarios === initial.scenarios && common === initial.common) return;
    let live = true;
    const timer = setTimeout(() => {
      api<Simulation>('PUT', `/simulations/${initial.id}`, { scenarios, common }).then((s) => live && setSim(s)).catch((e) => live && fail(e));
    }, 120);
    return () => { live = false; clearTimeout(timer); };
  }, [scenarios, common, initial, fail]);

  const jobs = scenarios.map((s) => sim.jobs.find((j) => j.id === s.job_id)!);
  const names = jobs.map((j) => (jobs.filter((x) => x.company === j.company).length > 1 ? j.title : j.company));
  const s = scenarios[focus];
  const set = (patch: Partial<Scenario>) => { setScenarios((all) => all.map((x, i) => (i === focus ? { ...x, ...patch } : x))); };
  const setAll = (patch: Partial<Common>) => { setCommon((c) => ({ ...c, ...patch })); };
  const jt = (n: number) => `Rp${number(n)} jt`;
  const money = (label: string, value: number, max: number, onChange: (n: number) => void, step = 0.1): ReactNode => (
    <Range label={label} value={Math.round(value / 1e5) / 10} min={0} max={max} step={step} show={jt} onChange={(n) => onChange(Math.round(n * 1e6))} />
  );

  const controls = (
    <Sheet style={{ gap: space.l }}>
      <View style={{ gap: space.s }}>
        <Txt v="heading">Ubah asumsinya</Txt>
        <Txt v="small" tone="soft">Nilai awal adalah estimasi kasar per kota. Geser sesuai keadaan Anda.</Txt>
      </View>
      {jobs.length > 1 ? (
        <View accessibilityRole="radiogroup" accessibilityLabel="Lowongan yang diubah" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          {names.map((n, i) => <Chip key={n} label={n} selected={i === focus} onPress={() => setFocus(i)} />)}
        </View>
      ) : null}
      <View key={focus}>
        {jobs[focus].salary_min ? null : <Banner>Gaji tidak dicantumkan di iklan. Angka awal hanya contoh, jadi isi perkiraan Anda.</Banner>}
        {money('Gaji bersih per bulan', s.salary, 40, (salary) => set({ salary }), 0.5)}
        {money('Sewa tempat tinggal', s.rent, 10, (rent) => set({ rent }))}
        {money('Makan dan kebutuhan', s.living, 12, (living) => set({ living }))}
        {money('Transportasi', s.transport, 4, (transport) => set({ transport }))}
        <Range label="Perjalanan sekali jalan" value={s.commute_minutes} min={0} max={180} step={5} show={(n) => `${n} menit`} onChange={(commute_minutes) => set({ commute_minutes })} />
        <Range label="Hari ke kantor" value={s.office_days} min={0} max={6} step={1} show={(n) => `${n} hari/minggu`} onChange={(office_days) => set({ office_days })} />
        <Range label="Jam kerja" value={s.hours_week} min={20} max={70} step={1} show={(n) => `${n} jam/minggu`} onChange={(hours_week) => set({ hours_week })} />
        <Range label="Kenaikan gaji" value={s.growth_pct} min={0} max={25} step={1} show={(n) => `${n}% per tahun`} onChange={(growth_pct) => set({ growth_pct })} />
      </View>
      <View>
        <Txt v="strong">Berlaku untuk semua</Txt>
        <Range label="Lama simulasi" value={common.years} min={1} max={5} step={1} show={(n) => `${n} tahun`} onChange={(years) => setAll({ years })} />
        {money('Tabungan sekarang', common.initial_savings, 100, (initial_savings) => setAll({ initial_savings }), 1)}
        {money('Kiriman untuk keluarga', common.family_support, 10, (family_support) => setAll({ family_support }))}
      </View>
    </Sheet>
  );

  return (
    <Page aside={wide ? (
      // Ruang di sekeliling panel menjaga bayangannya tidak terpotong area gulir.
      <View style={{ margin: -space.l, padding: space.l, maxHeight: `calc(100vh - ${BAR + 64}px)`, overflowY: 'auto', scrollbarWidth: 'thin' } as unknown as ViewStyle}>{controls}</View>
    ) : undefined}>
      <View style={{ gap: space.s }}>
        <Button kind="plain" icon={ArrowLeft} label="Kembali ke lowongan" onPress={() => router.replace({ pathname: '/sesi', params: { id: sim.session_id } })} style={{ alignSelf: 'flex-start', marginLeft: -space.s }} />
        <Txt v="title">Seperti apa hidup Anda nanti?</Txt>
      </View>
      <Sheet style={{ gap: space.xl }}>
        <SavingsChart series={sim.projections.map((projection, i) => ({ name: names[i], projection }))} />
        <Compare names={names} projections={sim.projections} />
        <Txt v="small" tone="soft">Hitungan memakai 13 kali gaji per tahun (termasuk THR) dan kenaikan biaya hidup {number(common.inflation_pct)}% per tahun. Ini gambaran, bukan nasihat keuangan.</Txt>
      </Sheet>
      {wide ? null : controls}
      <Story sim={sim} names={names} onChange={setSim} />
    </Page>
  );
}

export default function SimulatorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { data, error } = useData<Simulation>(id && /^[a-z0-9]+$/i.test(id) ? `/simulations/${id}` : null);
  if (data) return <Simulator key={data.id} initial={data} />;
  if (id && !error) return <Loading />;
  return (
    <Page narrow>
      <Sheet>
        <Txt v="heading">Simulasi tidak bisa dibuka</Txt>
        <Txt tone="soft">{error?.message ?? 'Pilih lowongan dari hasil pencarian untuk memulai simulasi.'}</Txt>
        <Button label="Ke beranda" onPress={() => router.replace('/')} style={{ alignSelf: 'flex-start' }} />
      </Sheet>
    </Page>
  );
}
