import { Search, X } from '@/components/icons';
import { useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';

import { answered, answerText, QUESTIONS } from '@/components/Preferences';
import { Range } from '@/components/Range';
import { Button, Chips, Field, focusRing, Page, Sheet, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { MODE } from '@/lib/format';
import { useAction, useData } from '@/lib/store';
import type { Preferences, Profile, Query, Session, WorkMode } from '@/lib/types';
import { radius, space, useTheme, useWide } from '@/theme';

const CITIES = ['Jakarta', 'Tangerang', 'Bogor', 'Bandung', 'Yogyakarta', 'Surabaya', 'Semarang', 'Denpasar'];

export function QueryForm({ value, onChange }: { value: Query; onChange: (q: Query) => void }) {
  const set = (patch: Partial<Query>) => onChange({ ...value, ...patch });
  return (
    <View style={{ gap: space.l }}>
      <Field label="Pekerjaan yang dicari" value={value.title} onChangeText={(title) => set({ title })} placeholder="Misalnya Data Analyst" maxLength={100} />
      <Chips label="Kota" value={value.city} onChange={(city) => set({ city })} options={[{ value: '', label: 'Di mana saja' }, ...CITIES.map((c) => ({ value: c, label: c }))]} />
      <Chips<WorkMode> label="Cara kerja" value={value.work_mode} onChange={(work_mode) => set({ work_mode })} options={(Object.keys(MODE) as WorkMode[]).map((m) => ({ value: m, label: MODE[m] }))} />
      <Range label="Gaji minimum" value={value.min_salary / 1e6} min={0} max={30} step={1} show={(n) => (n ? `Rp${n} jt` : 'Tanpa batas')} onChange={(n) => set({ min_salary: n * 1e6 })} />
    </View>
  );
}

export function Review({ session, aside }: { session: Session; aside: ReactNode }) {
  const t = useTheme();
  const wide = useWide();
  const router = useRouter();
  const { busy, run } = useAction();
  const [profile, setProfile] = useState<Profile>(session.profile!);
  const [query, setQuery] = useState<Query>(session.query ?? { title: session.profile!.headline, city: '', work_mode: '', min_salary: 0 });
  const { data: prefs } = useData<Preferences>('/preferences');
  const [skill, setSkill] = useState('');
  const set = (patch: Partial<Profile>) => setProfile((p) => ({ ...p, ...patch }));

  const addSkill = () => {
    const name = skill.trim();
    if (name && !profile.skills.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      set({ skills: [...profile.skills, { name, evidence: 'Ditambahkan oleh Anda' }] });
    }
    setSkill('');
  };
  const known = prefs?.answers ? QUESTIONS.filter((q) => answered(q, prefs.answers!)) : [];
  const half = wide ? { flex: 1 } : undefined;

  return (
    <Page aside={aside} footer={
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.m }}>
      {wide ? <Txt v="strong" style={{ flexShrink: 1 }}>{[query.title.trim() || 'Isi pekerjaan yang dicari', query.city, query.work_mode && MODE[query.work_mode]].filter(Boolean).join(', ')}</Txt> : null}
      <Button
        icon={Search} label="Cari pekerjaan" busy={!!busy} disabled={query.title.trim().length < 2} style={{ flexGrow: wide ? 0 : 1 }}
        onPress={() => run('go', async () => {
          await api('POST', `/sessions/${session.id}/resume`, {
            step: 'confirm_profile', value: { profile, query: { ...query, title: query.title.trim() } },
          });
        })}
      />
      </View>}>
      <View style={{ gap: space.s }}>
        <Txt v="title">Apa yang Anda cari?</Txt>
        <Txt tone="soft">Tentukan tujuan Anda, lalu pastikan hasil bacaan dokumen di bawah sudah benar.</Txt>
      </View>
      <Sheet><QueryForm value={query} onChange={setQuery} /></Sheet>

      {prefs?.enabled ? (
        <View style={{ gap: space.m }}>
          <View>
            <Txt v="heading">Yang penting bagi Anda</Txt>
            <Txt v="small" tone="soft">Diambil dari profil Anda untuk mengurutkan hasil dan menulis surat.</Txt>
          </View>
          <Sheet>
            {known.length ? known.map((q) => (
              <View key={q.key} style={{ flexDirection: 'row', gap: space.m }}>
                <Txt v="small" tone="soft" style={{ width: 96 }}>{q.short}</Txt>
                <Txt v="label" style={{ flex: 1, lineHeight: 20 }}>{answerText(q, prefs.answers!)}</Txt>
              </View>
            )) : <Txt>Belum ada jawaban, jadi semua prioritas dianggap sama.</Txt>}
            <Button
              kind="quiet" label={known.length ? 'Ubah jawaban' : 'Jawab 5 pertanyaan'} style={{ alignSelf: 'flex-start' }}
              onPress={() => router.push(known.length ? '/tentang-saya' : '/kenalan')} />
          </Sheet>
        </View>
      ) : null}

      <View style={{ gap: space.m }}>
        <Txt v="heading">Yang terbaca dari dokumen</Txt>
        <Sheet style={{ gap: space.l }}>
          <View style={{ flexDirection: wide ? 'row' : 'column', gap: space.m }}>
            <View style={half}><Field label="Nama" value={profile.name} onChangeText={(name) => set({ name })} maxLength={200} /></View>
            <View style={half}><Field label="Profesi" value={profile.headline} onChangeText={(headline) => set({ headline })} maxLength={200} /></View>
          </View>
          <Range label="Pengalaman kerja" value={Math.round(profile.years_experience)} min={0} max={20} step={1} show={(n) => `${n} tahun`} onChange={(years_experience) => set({ years_experience })} />
          <View style={{ gap: space.s }}>
            <Txt v="label">Keterampilan</Txt>
            {profile.skills.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
                {profile.skills.map((s) => (
                  <View key={s.name} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: t.sunk, borderRadius: radius.pill, paddingLeft: 14 }}>
                    <Txt v="label">{s.name}</Txt>
                    <Pressable
                      accessibilityRole="button" accessibilityLabel={`Hapus keterampilan ${s.name}`}
                      onPress={() => set({ skills: profile.skills.filter((x) => x !== s) })}
                      style={(p) => [{ padding: 11, borderRadius: radius.pill }, focusRing(t, (p as { focused?: boolean }).focused)]}>
                      <X size={15} color={t.soft} />
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : <Txt v="small" tone="soft">Belum ada yang terbaca. Tambahkan sendiri di bawah.</Txt>}
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.s }}>
              <View style={{ flex: 1 }}><Field label="Tambah keterampilan" value={skill} onChangeText={setSkill} onSubmitEditing={addSkill} maxLength={60} /></View>
              <Button kind="quiet" label="Tambah" disabled={!skill.trim()} onPress={addSkill} />
            </View>
          </View>
          {profile.experiences.length ? (
            <View style={{ gap: space.m }}>
              <Txt v="label">Riwayat kerja</Txt>
              {profile.experiences.map((e, i) => (
                <View key={i}>
                  <Txt v="strong">{e.title}</Txt>
                  <Txt v="small" tone="soft">{[e.company, e.period].filter(Boolean).join(', ')}</Txt>
                </View>
              ))}
            </View>
          ) : null}
          {profile.certificates.length ? (
            <View style={{ gap: 4 }}>
              <Txt v="label">Sertifikat</Txt>
              {profile.certificates.map((c, i) => <Txt key={i}>{[c.name, c.issuer].filter(Boolean).join(', ')}</Txt>)}
            </View>
          ) : null}
        </Sheet>
      </View>
    </Page>
  );
}
