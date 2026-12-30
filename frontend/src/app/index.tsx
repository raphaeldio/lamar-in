import { Redirect, useRouter } from 'expo-router';
import { ArrowRight, Bell, FileUp } from '@/components/icons';
import { Platform, Pressable, View } from 'react-native';

import { KartuKarier } from '@/components/KartuKarier';
import { Button, focusRing, Loading, Page, Sheet, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { when } from '@/lib/format';
import { useScene } from '@/lib/scene';
import { useAction, useData } from '@/lib/store';
import type { Notice, Preferences, Session, SessionSummary, TrackedApplication } from '@/lib/types';
import { mark, radius, space, useTheme, useWide } from '@/theme';

const STEP_TEXT: Record<string, string> = {
  confirm_profile: 'Menunggu Anda memeriksa profil', select_jobs: 'Menunggu pilihan lowongan',
  paywall: 'Menunggu pembayaran', approve: 'Lamaran siap diperiksa', done: 'Selesai',
};

function statusText(s: SessionSummary) {
  if (s.status === 'collecting') return 'Menunggu dokumen';
  if (s.status === 'running') return 'Agent sedang bekerja';
  if (s.status === 'error') return 'Perlu dicoba lagi';
  if (s.status === 'done') return `${s.applied} lamaran diproses`;
  return STEP_TEXT[s.step] ?? '';
}

export default function Home() {
  const t = useTheme();
  const wide = useWide();
  const router = useRouter();
  const { busy, run } = useAction();
  const { data: sessions, error } = useData<SessionSummary[]>('/sessions');
  const { data: apps } = useData<TrackedApplication[]>('/applications');
  const { data: prefs, error: prefsError } = useData<Preferences>('/preferences');
  const { data: notices } = useData<Notice[]>('/notifications');

  const anySent = apps?.some((a) => a.sent_at);
  // Beranda kosong menaruh matahari di belakang kartu.
  useScene(sessions?.length === 0 ? 0.72 : anySent ? 0.85 : 0.4);

  const begin = (sample: boolean) => run(sample ? 'sample' : 'new', async () => {
    const s = await api<Session>('POST', '/sessions');
    if (sample) {
      await api('POST', `/sessions/${s.id}/sample`);
      await api('POST', `/sessions/${s.id}/start`);
    }
    router.push({ pathname: '/sesi', params: { id: s.id } });
  });

  if (!sessions) return error ? <Page narrow><Sheet><Txt v="heading">Beranda belum bisa dimuat</Txt><Txt tone="soft">{error.message}</Txt></Sheet></Page> : <Loading />;

  if (sessions.length === 0) {
    if (!prefs && !prefsError) return <Loading />;
    if (prefs?.enabled && !prefs.onboarded) return <Redirect href="/kenalan" />;
    return (
      <Page>
        <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'stretch', gap: wide ? 64 : space.xl, paddingTop: wide ? 72 : space.s }}>
          <View style={{ flex: wide ? 1.1 : undefined, gap: space.l }}>
            <Txt v="hero" style={wide ? { fontSize: 84, lineHeight: 80, letterSpacing: -3.6 } : undefined}>Satu CV, semua lamaran beres.</Txt>
            <Txt tone="soft" style={{ fontSize: 18, lineHeight: 27, maxWidth: 440 }}>
              Unggah dokumen Anda. Agent mencari lowongan yang cocok 90% ke atas, menulis lamarannya, dan mengabari setiap balasan.
            </Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
              <Button icon={FileUp} label="Unggah CV" busy={busy === 'new'} disabled={!!busy} onPress={() => begin(false)} />
              <Button kind="quiet" label="Coba dengan CV contoh" busy={busy === 'sample'} disabled={!!busy} onPress={() => begin(true)} />
            </View>
          </View>
          <View {...mark({ float: '' })} style={{ flex: wide ? 0.8 : undefined }}>
            <KartuKarier
              name="Nama Anda" title="Profesi Anda"
              lines={[{ label: 'Keterampilan', value: 'Dibaca dari CV' }, { label: 'Pengalaman', value: 'Dihitung otomatis' }, { label: 'Sertifikat', value: 'Ikut dilampirkan' }]}
              stamps={[{ label: 'Terbaca', tilt: -5 }, { label: 'Cocok 90%', tilt: 3 }, { label: 'Terkirim', tilt: -3 }]}
            />
          </View>
        </View>
      </Page>
    );
  }

  const sent = (apps ?? []).filter((a) => a.sent_at);
  const replied = sent.filter((a) => a.replies.length).length;
  const good = sent.filter((a) => ['interview', 'test', 'offer'].includes(a.status)).length;
  const todo = (apps ?? []).filter((a) => ['manual', 'failed', 'unknown'].includes(a.status)).length;
  return (
    <Page>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.m }}>
        <Txt v="title">Beranda</Txt>
        <Button icon={FileUp} label="Pencarian baru" busy={busy === 'new'} onPress={() => begin(false)} />
      </View>

      {sent.length || todo ? (
        <Pressable
          accessibilityRole="link" accessibilityLabel="Lihat semua lamaran" onPress={() => router.push('/lacak')}
          {...mark({ glass: 'card', tilt: '' })}
          style={(s) => [{ borderRadius: radius.m, padding: space.xl, gap: space.m }, Platform.OS === 'web' ? null : { backgroundColor: t.card }, focusRing(t, (s as { focused?: boolean }).focused)]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Txt v="label" tone="cardInk">Kabar lamaran</Txt>
            <ArrowRight size={18} color={t.cardInk} />
          </View>
          <Txt v="title" tone="cardInk" accessibilityRole="text" aria-level={undefined}>
            {good ? `${good} perusahaan ingin lanjut` : replied ? `${replied} perusahaan sudah membalas` : sent.length ? `${sent.length} lamaran menunggu balasan` : 'Lamaran Anda siap dikirim'}
          </Txt>
          <Txt v="small" tone="cardSoft">
            {[`${sent.length} terkirim`, `${replied} dibalas`, todo ? `${todo} perlu tindakan` : ''].filter(Boolean).join(', ')}
          </Txt>
        </Pressable>
      ) : null}

      <View style={{ flexDirection: wide ? 'row' : 'column', gap: space.xl, alignItems: 'stretch' }}>
        <View style={{ flex: wide ? 1 : undefined, gap: space.m }}>
          <Txt v="heading">Pencarian Anda</Txt>
          <Sheet style={{ padding: 0, gap: 0 }}>
            {sessions.map((s) => (
              <Pressable
                key={s.id} accessibilityRole="link" onPress={() => router.push({ pathname: '/sesi', params: { id: s.id } })}
                style={(p) => [{ paddingVertical: space.l, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: space.m, borderRadius: radius.m, backgroundColor: (p as { hovered?: boolean }).hovered ? t.sunk : 'transparent' }, focusRing(t, (p as { focused?: boolean }).focused)]}>
                <View style={{ flex: 1 }}>
                  <Txt v="strong">{s.query?.title ?? 'Pencarian baru'}</Txt>
                  <Txt v="small" tone="soft">{statusText(s)}</Txt>
                </View>
                <Txt v="small" tone="soft">{when(s.created)}</Txt>
              </Pressable>
            ))}
          </Sheet>
        </View>
        <View style={{ flex: wide ? 1 : undefined, gap: space.m }}>
          <Txt v="heading">Kabar terbaru</Txt>
          <Sheet>
            {notices?.length ? notices.slice(0, 5).map((n) => (
              <View key={n.id} style={{ flexDirection: 'row', gap: space.m }}>
                <Bell size={16} color={t.soft} style={{ marginTop: 3 }} />
                <View style={{ flex: 1 }}>
                  <Txt v="strong">{n.payload.title}</Txt>
                  <Txt v="small">{n.payload.body}</Txt>
                  <Txt v="small" tone="soft">{when(n.created)}</Txt>
                </View>
              </View>
            )) : <Txt v="small" tone="soft">Ringkasan hasil lamaran dan balasan HR akan muncul di sini.</Txt>}
          </Sheet>
        </View>
      </View>
    </Page>
  );
}
