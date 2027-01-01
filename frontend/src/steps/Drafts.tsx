import { useRouter } from 'expo-router';
import { ChevronDown, ChevronUp, Mail, Send } from '@/components/icons';
import { type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Banner, Button, Field, focusRing, Page, Sheet, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { STATUS } from '@/lib/format';
import { useAction, useStore } from '@/lib/store';
import type { Application, Session } from '@/lib/types';
import { radius, space, useTheme, useWide } from '@/theme';

import { Guide } from './Guide';

type Edit = { subject: string; body: string };

export function Drafts({ session, aside }: { session: Session; aside: ReactNode }) {
  const t = useTheme();
  const wide = useWide();
  const { me } = useStore();
  const { busy, run } = useAction();
  const drafts = session.applications.filter((a) => a.status === 'draft');
  const [excluded, setExcluded] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(drafts[0]?.id ?? null);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const chosen = drafts.filter((a) => !excluded.includes(a.id));
  const byEmail = chosen.filter((a) => a.job.email).length;
  const gmail = !!me?.live.gmail && !!me.gmail;

  const textOf = (a: Application): Edit => edits[a.id] ?? { subject: a.subject, body: a.body };
  const edit = (a: Application, patch: Partial<Edit>) => setEdits((e) => ({ ...e, [a.id]: { ...textOf(a), ...patch } }));
  const invalid = chosen.find((a) => textOf(a).subject.trim().length < 3 || textOf(a).body.trim().length < 20);

  const send = () => run('send', async () => {
    for (const a of chosen) {
      if (edits[a.id]) await api('PATCH', `/applications/${a.id}`, edits[a.id]);
    }
    await api('POST', `/sessions/${session.id}/resume`, { step: 'approve', value: { application_ids: chosen.map((a) => a.id) } });
  });

  const destination = !byEmail ? 'Perusahaan ini menerima lamaran lewat formulir di situsnya. Setelah disiapkan, Anda dipandu mengirimnya satu per satu.'
    : !gmail ? 'Mode simulasi: tidak ada email sungguhan yang keluar, dan balasan HR dibuat otomatis.'
    : me.demo_redirect ? `Dikirim dari ${me.gmail}. Mode demo mengalihkan semua email ke alamat uji, bukan ke perusahaan.`
      : `Dikirim dari ${me.gmail} langsung ke perusahaan.`;

  return (
    <Page aside={aside} footer={
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: space.s, alignItems: wide ? 'center' : 'stretch' }}>
        <View style={{ flex: wide ? 1 : undefined }}>
          <Txt v="strong">{byEmail} lewat email{chosen.length > byEmail ? `, ${chosen.length - byEmail} lewat situs` : ''}</Txt>
          <Txt v="small" tone="soft">{invalid ? `Lengkapi lamaran untuk ${invalid.job.company}` : 'Tidak ada yang terkirim sebelum Anda menekan tombol ini'}</Txt>
        </View>
        <Button icon={Send} label={byEmail || !chosen.length ? `Kirim ${chosen.length} lamaran` : `Siapkan ${chosen.length} lamaran`} busy={busy === 'send'} disabled={!chosen.length || !!invalid} onPress={send} />
      </View>}>
      <View style={{ gap: space.s }}>
        <Txt v="title">Periksa sebelum dikirim</Txt>
        <Txt tone="soft">Surat hanya memakai fakta dari dokumen Anda. Ubah bagian mana pun.{byEmail ? ' CV dan sertifikat ikut terlampir.' : ''}</Txt>
      </View>
      <Banner icon={Mail}>{destination}</Banner>
      <View style={{ gap: space.m }}>
        {drafts.map((a) => {
          const shown = open === a.id;
          const out = excluded.includes(a.id);
          return (
            <Sheet key={a.id} style={{ padding: 0, gap: 0, opacity: out ? 0.6 : 1 }}>
              <Pressable
                accessibilityRole="button" accessibilityState={{ expanded: shown }} aria-expanded={shown} onPress={() => setOpen(shown ? null : a.id)}
                style={(s) => [{ flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.l, borderRadius: radius.m }, focusRing(t, (s as { focused?: boolean }).focused)]}>
                <View style={{ flex: 1 }}>
                  <Txt v="strong">{a.job.title}</Txt>
                  <Txt v="small" tone="soft">{a.job.company}{out ? ', tidak dikirim' : a.job.email ? `, ke ${a.job.email}` : ', lewat situs perusahaan'}</Txt>
                </View>
                {shown ? <ChevronUp size={20} color={t.soft} /> : <ChevronDown size={20} color={t.soft} />}
              </Pressable>
              {shown ? (
                <View style={{ padding: space.l, paddingTop: 0, gap: space.m }}>
                  <Field label="Subjek" value={textOf(a).subject} onChangeText={(subject) => edit(a, { subject })} maxLength={200} editable={!busy} />
                  <Field label="Isi surat" value={textOf(a).body} onChangeText={(body) => edit(a, { body })} maxLength={8000} multiline editable={!busy} style={{ minHeight: 460, textAlignVertical: 'top' }} />
                  <Button kind={out ? 'quiet' : 'plain'} label={out ? 'Sertakan lagi' : 'Jangan kirim yang ini'} onPress={() => setExcluded((e) => (out ? e.filter((x) => x !== a.id) : [...e, a.id]))} style={{ alignSelf: 'flex-start' }} />
                </View>
              ) : null}
            </Sheet>
          );
        })}
      </View>
    </Page>
  );
}

export function Done({ session, aside }: { session: Session; aside: ReactNode }) {
  const router = useRouter();
  const manual = session.applications.filter((a) => a.status === 'manual');
  const rest = session.applications.filter((a) => ['failed', 'unknown'].includes(a.status));
  const sent = session.applications.filter((a) => !['draft', 'skipped', 'manual', 'failed', 'unknown'].includes(a.status)).length;
  return (
    <Page aside={aside}>
      <View style={{ gap: space.s }}>
        <Txt v="title">{sent ? `${sent} lamaran terkirim` : manual.length ? 'Tinggal dikirim lewat situs' : 'Lamaran selesai diproses'}</Txt>
        <Txt tone="soft">{manual.length ? `${manual.length} perusahaan hanya menerima lamaran lewat formulirnya. Ikuti langkah di bawah, satu per satu.` : 'Agent memantau balasan email dan memberi tahu Anda begitu ada kabar.'}</Txt>
      </View>
      {manual.length ? <Guide apps={manual} /> : null}
      {rest.length ? (
        <Sheet>
          <Txt v="heading">Butuh perhatian Anda</Txt>
          {rest.map((a) => (
            <View key={a.id}>
              <Txt v="strong">{a.job.title}, {a.job.company}</Txt>
              <Txt v="small" tone="stamp">{STATUS[a.status].label}. {a.note}</Txt>
            </View>
          ))}
        </Sheet>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
        <Button kind={manual.length ? 'quiet' : 'primary'} label="Lacak lamaran" onPress={() => router.push('/lacak')} />
        <Button kind="quiet" label="Atur notifikasi" onPress={() => router.push('/pengaturan')} />
      </View>
    </Page>
  );
}
