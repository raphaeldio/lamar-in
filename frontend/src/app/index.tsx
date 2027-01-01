import { type Href, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Platform, Pressable, View, type ViewStyle } from 'react-native';

import { ArrowRight, FileUp, Search } from '@/components/icons';
import { KartuKarier } from '@/components/KartuKarier';
import { answered, answerText, QUESTIONS } from '@/components/Preferences';
import { Button, focusRing, Glass, Loading, Page, Sheet, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { pickFiles, sendFiles } from '@/lib/files';
import { when } from '@/lib/format';
import { useAction, useData } from '@/lib/store';
import type { Notice, Preferences, Session, SessionSummary, TrackedApplication } from '@/lib/types';
import { mark, radius, space, useTheme, useWide } from '@/theme';

const STEP_TEXT: Record<string, string> = {
  confirm_profile: 'Siap mencari', select_jobs: 'Menunggu pilihan lowongan',
  paywall: 'Menunggu pembayaran', approve: 'Lamaran siap diperiksa', done: 'Selesai',
};

function statusText(s: SessionSummary) {
  if (s.status === 'collecting') return 'Menunggu CV';
  if (s.status === 'running') return 'Agent sedang bekerja';
  if (s.status === 'error') return 'Perlu dicoba lagi';
  if (s.status === 'done') return `${s.applied} lamaran diproses`;
  return STEP_TEXT[s.step] ?? '';
}

interface Next { title: string; body: string; action: string; href: Href | null }

/** Satu hal yang paling perlu dikerjakan sekarang. `href` kosong berarti mulai pencarian baru. */
function nextStep(sessions: SessionSummary[], apps: TrackedApplication[]): Next {
  const open = (s: SessionSummary): Href => ({ pathname: '/sesi', params: { id: s.id } });
  const about = (s: SessionSummary) => (s.query ? `Pencarian ${s.query.title}` : 'Pencarian terakhir Anda');
  const count = (...status: string[]) => apps.filter((a) => status.includes(a.status)).length;

  const review = sessions.find((s) => s.status === 'waiting' && s.step === 'approve');
  if (review) return { title: 'Lamaran Anda siap diperiksa', body: `${about(review)}. Tidak ada yang terkirim sebelum Anda setuju.`, action: 'Periksa lamaran', href: open(review) };
  const manual = count('manual');
  if (manual) return { title: `${manual} lamaran belum Anda kirim`, body: 'Suratnya sudah siap. Kami pandu satu per satu di situs perusahaan.', action: 'Kirim sekarang', href: '/kirim' };
  const stuck = count('failed', 'unknown');
  if (stuck) return { title: `${stuck} lamaran perlu dicek`, body: 'Pengirimannya gagal atau belum pasti sampai.', action: 'Lihat lamaran', href: '/lacak' };

  // Undangan HR didahulukan, kecuali pengguna sudah memulai pencarian yang lebih baru.
  const last = sessions[0];
  const good = apps.filter((a) => ['interview', 'test', 'offer'].includes(a.status));
  const reply = good.flatMap((a) => a.replies).sort((a, b) => b.created - a.created)[0];
  const unfinished = last.status !== 'done';
  if (reply && !(unfinished && last.created > reply.created)) {
    return { title: `${good.length} perusahaan ingin lanjut`, body: reply.summary, action: 'Lihat balasan', href: '/lacak' };
  }
  if (last.status === 'error') return { title: 'Agent berhenti di tengah jalan', body: `${about(last)}. Pekerjaan Anda tersimpan.`, action: 'Buka', href: open(last) };
  if (last.status === 'collecting') return { title: 'CV Anda belum diunggah', body: 'Pilih berkasnya, lalu agent langsung membacanya.', action: 'Unggah CV', href: open(last) };
  if (last.status === 'running') return { title: 'Agent sedang bekerja', body: `${about(last)}. Halaman ini berubah sendiri saat selesai.`, action: 'Lihat progres', href: open(last) };
  if (last.step === 'confirm_profile') return { title: 'CV Anda sudah dibaca', body: 'Pastikan pekerjaan yang dicari, lalu mulai.', action: 'Lanjutkan', href: open(last) };
  if (unfinished) return { title: 'Pilih lowongan untuk dilamar', body: `${about(last)}. Yang paling cocok sudah kami centang.`, action: 'Lihat lowongan', href: open(last) };
  const sent = apps.filter((a) => a.status === 'sent' || a.status === 'received').length;
  if (sent) return { title: `${sent} lamaran menunggu balasan`, body: 'Kami kabari begitu ada balasan. Sambil menunggu, cari posisi lain.', action: 'Lihat lamaran', href: '/lacak' };
  return { title: 'Mulai pencarian berikutnya', body: 'CV dan jawaban Anda sudah tersimpan.', action: 'Pencarian baru', href: null };
}

/** Satu kotak bento: kaca dengan garis tepi yang tegas. */
function Tile({ title, children, style }: { title: string; children: ReactNode; style?: ViewStyle }) {
  const t = useTheme();
  return (
    <Glass style={[{ borderWidth: 1.5, borderColor: t.edge, padding: 20, gap: space.m }, style]}>
      <Txt v="heading">{title}</Txt>
      {children}
    </Glass>
  );
}

export default function Home() {
  const t = useTheme();
  const wide = useWide();
  const router = useRouter();
  const { busy, run } = useAction();
  const { data: sessions, error } = useData<SessionSummary[]>('/sessions');
  const { data: apps } = useData<TrackedApplication[]>('/applications');
  const { data: prefs } = useData<Preferences>('/preferences');
  const { data: notices } = useData<Notice[]>('/notifications');

  const open = (id: string) => router.push({ pathname: '/sesi', params: { id } });
  /** Pengguna baru berkenalan selagi agent membaca CV. */
  const enter = async (id: string) => {
    await api('POST', `/sessions/${id}/start`);
    const p = await api<Preferences>('GET', '/preferences');
    if (p.enabled && !p.onboarded) router.push({ pathname: '/kenalan', params: { sesi: id } });
    else open(id);
  };
  const upload = () => run('new', async () => {
    const assets = await pickFiles();
    if (!assets) return;
    const s = await api<Session>('POST', '/sessions');
    try {
      await sendFiles(s.id, 'cv', assets);
    } catch (e) {
      open(s.id); // Berkas ditolak: pengguna memilih lagi di layar unggah.
      throw e;
    }
    await enter(s.id);
  });
  const sample = () => run('sample', async () => {
    const s = await api<Session>('POST', '/sessions');
    await api('POST', `/sessions/${s.id}/sample`);
    await enter(s.id);
  });
  const again = () => run('again', async () => open((await api<Session>('POST', '/sessions', { reuse: true })).id));

  if (!sessions || !apps) return error ? <Page narrow><Sheet><Txt v="heading">Beranda belum bisa dimuat</Txt><Txt tone="soft">{error.message}</Txt></Sheet></Page> : <Loading />;

  if (sessions.length === 0) {
    return (
      <Page>
        <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'stretch', gap: wide ? 64 : space.xl, paddingTop: wide ? 72 : space.s }}>
          <View style={{ flex: wide ? 1.1 : undefined, gap: space.l }}>
            <Txt v="hero" style={wide ? { fontSize: 84, lineHeight: 80, letterSpacing: -3.6 } : undefined}>Satu CV, semua lamaran beres.</Txt>
            <Txt tone="soft" style={{ fontSize: 18, lineHeight: 27, maxWidth: 440 }}>
              Pilih CV Anda dan agent langsung membacanya, mencari lowongan yang cocok 90% ke atas, lalu menulis lamarannya.
            </Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
              <Button icon={FileUp} label="Unggah CV" busy={busy === 'new'} disabled={!!busy} onPress={upload} />
              <Button kind="quiet" label="Coba dengan CV contoh" busy={busy === 'sample'} disabled={!!busy} onPress={sample} />
            </View>
            <Txt v="small" tone="soft">PDF, JPG, atau PNG, maksimal 10 MB. Sertifikat dan portofolio bisa ditambahkan setelahnya.</Txt>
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

  const ready = sessions.some((s) => s.ready);
  const next = nextStep(sessions, apps);
  const start = ready ? again : upload;
  const sent = apps.filter((a) => !['manual', 'failed', 'unknown', 'sending'].includes(a.status));
  const totals: [string, number][] = [
    ['Dikirim', sent.length], ['Dibalas', sent.filter((a) => a.replies.length).length],
    ['Berlanjut', sent.filter((a) => ['interview', 'test', 'offer'].includes(a.status)).length],
  ];
  const known = prefs?.answers ? QUESTIONS.filter((q) => answered(q, prefs.answers!)) : [];
  const row: ViewStyle = { flexDirection: wide ? 'row' : 'column', gap: space.l, alignItems: 'stretch' };
  const cell = (flex: number): ViewStyle => (wide ? { flex, minWidth: 0 } : {});

  return (
    <Page>
      <Txt v="title">Beranda</Txt>
      <View style={{ gap: space.l }}>
        <View style={row}>
          <Pressable
            accessibilityRole="button" accessibilityLabel={`${next.title}. ${next.action}`} disabled={!!busy} onPress={() => (next.href ? router.push(next.href) : start())}
            {...mark({ glass: 'card', tilt: '' })}
            style={(s) => [{ borderRadius: radius.m, borderWidth: 1.5, borderColor: t.cardInk, padding: space.xl, gap: space.m, minHeight: wide ? 300 : 230 }, cell(2), Platform.OS === 'web' ? null : { backgroundColor: t.card }, focusRing(t, (s as { focused?: boolean }).focused)]}>
            <Txt v="label" tone="cardInk">Langkah berikutnya</Txt>
            <View style={{ flex: 1, justifyContent: 'flex-end', gap: space.s }}>
              <Txt v="hero" tone="cardInk" accessibilityRole="text" aria-level={undefined} style={wide ? undefined : { fontSize: 34, lineHeight: 36, letterSpacing: -1 }}>{next.title}</Txt>
              <Txt tone="cardSoft">{next.body}</Txt>
            </View>
            <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 48, paddingHorizontal: 20, borderRadius: radius.pill, backgroundColor: t.cardInk }}>
              <Txt v="strong" style={{ color: '#F8F2D8' }}>{next.action}</Txt>
              <ArrowRight size={18} color="#F8F2D8" />
            </View>
          </Pressable>

          <View style={[{ gap: space.l }, cell(1)]}>
            <Tile title="Pencarian baru" style={{ flexGrow: 1 }}>
              <Txt v="small" tone="soft">{ready ? 'Memakai CV dan jawaban yang tersimpan.' : 'Mulai dengan mengunggah CV.'}</Txt>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: 'auto' }}>
                <Button icon={ready ? Search : FileUp} label={ready ? 'Cari lagi' : 'Unggah CV'} busy={busy === 'again' || (!ready && busy === 'new')} disabled={!!busy} onPress={start} />
                {ready ? <Button kind="plain" label="Pakai CV lain" busy={busy === 'new'} disabled={!!busy} onPress={upload} /> : null}
              </View>
            </Tile>
            <Tile title="Ringkasan lamaran">
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.m }}>
                {totals.map(([label, n]) => (
                  <View key={label}>
                    <Txt v="title" accessibilityRole="text" aria-level={undefined}>{n}</Txt>
                    <Txt v="small" tone="soft">{label}</Txt>
                  </View>
                ))}
              </View>
            </Tile>
          </View>
        </View>

        <View style={row}>
          <Tile title="Kabar terbaru" style={cell(1.2)}>
            {notices?.length ? notices.slice(0, 3).map((n) => (
              <View key={n.id}>
                <Txt v="strong">{n.payload.title}</Txt>
                <Txt v="small" numberOfLines={3}>{n.payload.body}</Txt>
                <Txt v="small" tone="soft">{when(n.created)}</Txt>
              </View>
            )) : <Txt v="small" tone="soft">Hasil lamaran dan balasan HR akan muncul di sini.</Txt>}
          </Tile>
          <Tile title="Pencarian Anda" style={cell(1)}>
            <View style={{ marginHorizontal: -space.m }}>
              {sessions.slice(0, 4).map((s) => (
                <Pressable
                  key={s.id} accessibilityRole="link" onPress={() => open(s.id)}
                  style={(p) => [{ padding: space.m, borderRadius: radius.s, backgroundColor: (p as { hovered?: boolean }).hovered ? t.sunk : 'transparent' }, focusRing(t, (p as { focused?: boolean }).focused)]}>
                  <Txt v="strong">{s.query?.title ?? 'Pencarian baru'}</Txt>
                  <Txt v="small" tone="soft">{statusText(s)}, {when(s.created)}</Txt>
                </Pressable>
              ))}
            </View>
          </Tile>
          {prefs?.enabled ? (
            <Tile title="Prioritas Anda" style={cell(0.9)}>
              {known.length ? known.map((q) => (
                <View key={q.key}>
                  <Txt v="small" tone="soft">{q.short}</Txt>
                  <Txt v="label">{answerText(q, prefs.answers!)}</Txt>
                </View>
              )) : <Txt v="small" tone="soft">Lima pertanyaan singkat supaya hasilnya lebih sesuai dengan Anda.</Txt>}
              <Button kind="quiet" label={known.length ? 'Ubah' : 'Jawab sekarang'} hint={known.length ? 'Ubah prioritas' : 'Jawab lima pertanyaan'} onPress={() => router.push(known.length ? '/tentang-saya' : '/kenalan')} style={{ alignSelf: 'flex-start', marginTop: 'auto' }} />
            </Tile>
          ) : null}
        </View>
      </View>
    </Page>
  );
}
