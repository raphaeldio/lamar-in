import { useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Plus, Search, X } from '@/components/icons';
import { answered, answerText, QUESTIONS } from '@/components/Preferences';
import { Range } from '@/components/Range';
import { Button, Chips, Field, focusRing, Fold, Page, Sheet, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { pickFiles, sendFiles } from '@/lib/files';
import { MODE, number } from '@/lib/format';
import { useAction, useData } from '@/lib/store';
import type { Doc, Preferences, Profile, Query, Session, WorkMode } from '@/lib/types';
import { radius, space, useTheme, useWide } from '@/theme';

const CITIES = ['Jakarta', 'Tangerang', 'Bogor', 'Bandung', 'Yogyakarta', 'Surabaya', 'Semarang', 'Denpasar'];
const KIND: Record<Doc['kind'], string> = { cv: 'CV', certificate: 'Sertifikat', portfolio: 'Portofolio' };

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

function ProfileForm({ profile, onChange }: { profile: Profile; onChange: (p: Profile) => void }) {
  const t = useTheme();
  const wide = useWide();
  const [skill, setSkill] = useState('');
  const set = (patch: Partial<Profile>) => onChange({ ...profile, ...patch });
  const half = wide ? { flex: 1 } : undefined;
  const addSkill = () => {
    const name = skill.trim();
    if (name && !profile.skills.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      set({ skills: [...profile.skills, { name, evidence: 'Ditambahkan oleh Anda' }] });
    }
    setSkill('');
  };
  return (
    <>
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
    </>
  );
}

type Bio = 'birth' | 'gender' | 'education' | 'address' | 'phone' | 'email' | 'marital_status';
const BIODATA: { key: Bio; label: string; example?: string; max?: number }[] = [
  { key: 'birth', label: 'Tempat, tanggal lahir', example: 'Misalnya Bogor, 7 April 2001' },
  { key: 'gender', label: 'Jenis kelamin' },
  { key: 'education', label: 'Pendidikan terakhir' },
  { key: 'address', label: 'Alamat', max: 300 },
  { key: 'phone', label: 'No. HP' },
  { key: 'email', label: 'Email' },
  { key: 'marital_status', label: 'Status perkawinan' },
];

/** Satu konfirmasi pendek: isiannya sudah terisi dari CV dan profil, rinciannya dilipat. */
export function Review({ session, aside }: { session: Session; aside: ReactNode }) {
  const wide = useWide();
  const router = useRouter();
  const { busy, run } = useAction();
  const { data: prefs } = useData<Preferences>('/preferences');
  const [profile, setProfile] = useState<Profile>(session.profile!);
  const [edited, setEdited] = useState<Query | null>(session.query);
  const read = session.profile!;
  const query: Query = edited ?? {
    title: read.headline, city: CITIES.includes(read.city) ? read.city : '',
    work_mode: (prefs?.enabled && prefs.answers?.work_mode) || '', min_salary: 0,
  };
  const title = query.title.trim();
  const missing = BIODATA.filter((b) => !profile[b.key]?.trim()).map((b) => b.label.replace(',', '').toLowerCase());
  const known = prefs?.answers ? QUESTIONS.filter((q) => answered(q, prefs.answers!)) : [];
  const resume = (value: object) => api('POST', `/sessions/${session.id}/resume`, { step: 'confirm_profile', value });

  const add = (kind: Doc['kind']) => run(kind, async () => {
    const assets = await pickFiles(kind !== 'cv');
    if (!assets) return;
    await sendFiles(session.id, kind, assets);
    if (kind === 'cv') {
      for (const d of session.documents.filter((x) => x.kind === 'cv')) await api('DELETE', `/sessions/${session.id}/documents/${d.id}`);
    }
    await resume({ action: 'reread' });
  });

  return (
    <Page aside={aside} footer={
      <Button
        icon={Search} label="Cari pekerjaan" busy={busy === 'go'} disabled={title.length < 2 || !!busy} style={{ alignSelf: wide ? 'flex-end' : 'stretch' }}
        onPress={() => run('go', () => resume({ profile, query: { ...query, title } }))} />}>
      <View style={{ gap: space.s }}>
        <Txt v="title">{title ? `Cari ${title} ${query.city ? `di ${query.city}` : 'di mana saja'}?` : 'Pekerjaan apa yang Anda cari?'}</Txt>
        <Txt tone="soft">Sudah kami isi dari CV dan profil Anda. Ubah bila perlu, lalu mulai mencari.</Txt>
      </View>
      <Sheet><QueryForm value={query} onChange={setEdited} /></Sheet>

      <Fold title="Rincian CV" summary={[profile.name, `${number(profile.years_experience)} tahun pengalaman`, `${profile.skills.length} keterampilan`].filter(Boolean).join(', ')}>
        <ProfileForm profile={profile} onChange={setProfile} />
      </Fold>

      <Fold title="Biodata untuk surat" summary={missing.length ? `Belum diisi: ${missing.join(', ')}` : 'Lengkap'}>
        <Txt v="small" tone="soft">Ditulis di surat lamaran. Yang kosong tidak dicantumkan.</Txt>
        {BIODATA.map((b) => (
          <Field key={b.key} label={b.label} value={profile[b.key] ?? ''} placeholder={b.example} maxLength={b.max ?? 200} onChangeText={(v) => setProfile({ ...profile, [b.key]: v })} />
        ))}
      </Fold>

      <Fold title="Dokumen" summary={`${session.documents.length} berkas. Tambahkan sertifikat atau portofolio di sini.`}>
        <View style={{ gap: space.s }}>
          {session.documents.map((d) => (
            <View key={d.id} style={{ flexDirection: 'row', gap: space.m }}>
              <Txt v="small" tone="soft" style={{ width: 76 }}>{KIND[d.kind]}</Txt>
              <Txt v="small" numberOfLines={1} style={{ flex: 1 }}>{d.filename}</Txt>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          <Button kind="quiet" icon={Plus} label="Sertifikat" hint="Tambah sertifikat" busy={busy === 'certificate'} disabled={!!busy} onPress={() => add('certificate')} />
          <Button kind="quiet" icon={Plus} label="Portofolio" hint="Tambah portofolio" busy={busy === 'portfolio'} disabled={!!busy} onPress={() => add('portfolio')} />
          <Button kind="plain" label="Ganti CV" busy={busy === 'cv'} disabled={!!busy} onPress={() => add('cv')} />
        </View>
        <Txt v="small" tone="soft">Dokumen langsung dibaca ulang, jadi perubahan pada rincian CV di atas akan kembali seperti hasil bacaan.</Txt>
      </Fold>

      {prefs?.enabled ? (
        <Fold title="Prioritas Anda" summary={known.length ? known.slice(0, 3).map((q) => answerText(q, prefs.answers!)).join(', ') : 'Belum dijawab, jadi semua dianggap sama penting'}>
          {known.map((q) => (
            <View key={q.key} style={{ flexDirection: 'row', gap: space.m }}>
              <Txt v="small" tone="soft" style={{ width: 96 }}>{q.short}</Txt>
              <Txt v="label" style={{ flex: 1, lineHeight: 20 }}>{answerText(q, prefs.answers!)}</Txt>
            </View>
          ))}
          <Button
            kind="quiet" label={known.length ? 'Ubah jawaban' : 'Jawab 5 pertanyaan'} style={{ alignSelf: 'flex-start' }}
            onPress={() => router.push(known.length ? '/tentang-saya' : '/kenalan')} />
        </Fold>
      ) : null}
    </Page>
  );
}
