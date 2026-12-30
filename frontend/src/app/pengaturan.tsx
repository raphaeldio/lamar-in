import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Platform, View } from 'react-native';

import { Banner, Button, Field, Loading, Page, Sheet, Txt } from '@/components/ui';
import { api, forgetToken } from '@/lib/api';
import { when } from '@/lib/format';
import { enablePush, type PushState, pushState } from '@/lib/push';
import { useScene } from '@/lib/scene';
import { useAction, useData, useStore } from '@/lib/store';
import type { Me } from '@/lib/types';
import { space, useTheme } from '@/theme';

function WhatsApp({ me }: { me: Me }) {
  const t = useTheme();
  const { say } = useStore();
  const { busy, run } = useAction();
  const [phone, setPhone] = useState(me.phone);
  const { data: messages } = useData<{ id: string; body: string; status: string; created: number }[]>('/whatsapp');
  const digits = phone.replace(/\D/g, '');
  const save = (wa_opt_in: boolean) => run('wa', async () => {
    await api('PATCH', '/me', { phone: digits, wa_opt_in });
    say(wa_opt_in ? 'Ringkasan WhatsApp aktif' : 'Ringkasan WhatsApp dimatikan');
  });
  return (
    <Sheet>
      <Txt v="heading">WhatsApp</Txt>
      <Txt tone="soft">Terima ringkasan setiap kali lamaran selesai dikirim atau HR membalas.</Txt>
      {me.live.whatsapp ? null : <Banner>Mode simulasi: pesan hanya ditampilkan di bawah, tidak dikirim ke nomor Anda.</Banner>}
      <Field label="Nomor WhatsApp" value={phone} onChangeText={setPhone} keyboardType="phone-pad" inputMode="tel" placeholder="081234567890" maxLength={20} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
        <Button label={me.wa_opt_in ? 'Simpan nomor' : 'Aktifkan'} busy={busy === 'wa'} disabled={digits.length < 8 || digits.length > 15} onPress={() => save(true)} />
        {me.wa_opt_in ? <Button kind="plain" label="Matikan" disabled={!!busy} onPress={() => save(false)} /> : null}
      </View>
      {messages?.length ? (
        <View style={{ gap: space.s }}>
          <Txt v="label">Pesan terakhir</Txt>
          {messages.slice(0, 3).map((m) => (
            <View key={m.id} style={{ backgroundColor: t.goodWash, borderRadius: 12, borderTopLeftRadius: 2, padding: space.m, gap: 4, alignSelf: 'flex-start', maxWidth: '90%' }}>
              <Txt v="small">{m.body.replace(/\*/g, '')}</Txt>
              <Txt v="small" tone="soft" style={{ fontSize: 12 }}>{when(m.created)}, {m.status}</Txt>
            </View>
          ))}
        </View>
      ) : null}
    </Sheet>
  );
}

export default function SettingsScreen() {
  const { gmail } = useLocalSearchParams<{ gmail?: string }>();
  const router = useRouter();
  const { me, say, online } = useStore();
  const { busy, run } = useAction();
  const [push, setPush] = useState<PushState | null>(null);
  const [confirming, setConfirming] = useState(false);
  useScene(0.45);

  useEffect(() => { pushState().then(setPush); }, []);
  useEffect(() => {
    if (!gmail) return;
    if (gmail === 'ok') say('Gmail tersambung');
    else say('Gmail belum tersambung', 'Izinkan akses kirim dan baca email, lalu coba lagi.', 'error');
    router.setParams({ gmail: undefined });
  }, [gmail, say, router]);

  if (!me) return online ? <Loading /> : <Page narrow><Txt v="title">Pengaturan</Txt><Txt tone="soft">Pengaturan tampil setelah server terhubung.</Txt></Page>;

  const connect = () => run('gmail', async () => {
    const { url } = await api<{ url: string }>('POST', '/gmail/connect');
    if (Platform.OS === 'web') window.location.href = url;
    else await Linking.openURL(url);
  });
  const services: [string, boolean, string, string][] = [
    ['Pembaca dokumen dan penulis surat', me.live.ai, 'Gemini', 'Simulasi'], ['Lowongan', me.live.jobs, 'Papan karier resmi', 'Data contoh'],
    ['Email', me.live.gmail, 'Gmail', 'Simulasi'], ['WhatsApp', me.live.whatsapp, 'Cloud API', 'Simulasi'], ['Pembayaran', me.live.payment, 'Midtrans sandbox', me.all_free ? 'Semua fitur gratis' : 'Simulasi'],
  ];
  const pushText: Record<PushState, string> = {
    unsupported: 'Browser ini belum mendukung, atau aplikasi berjalan dalam mode pengembangan.',
    blocked: 'Notifikasi diblokir. Izinkan lewat pengaturan situs di browser Anda.',
    off: 'Dapatkan kabar walau aplikasi tertutup.', on: 'Aktif di perangkat ini.',
  };

  return (
    <Page narrow>
      <Txt v="title">Pengaturan</Txt>
      <Sheet>
        <Txt v="heading">Personalisasi</Txt>
        <Txt tone="soft">Lihat, ubah, atau hapus apa yang dipelajari aplikasi tentang prioritas dan gaya menulis Anda.</Txt>
        <Button kind="quiet" label="Buka profil pribadi" onPress={() => router.push('/tentang-saya')} style={{ alignSelf: 'flex-start' }} />
      </Sheet>
      <Sheet>
        <Txt v="heading">Gmail</Txt>
        <Txt tone="soft">Lamaran dikirim dari alamat Anda. Agent hanya membaca balasan pada percakapan lamaran itu.</Txt>
        {me.gmail ? (
          <>
            <Txt v="strong">{me.gmail}</Txt>
            {me.demo_redirect ? <Banner>Mode demo: semua lamaran dialihkan ke alamat uji, bukan ke perusahaan.</Banner> : null}
            <Button kind="quiet" label="Putuskan Gmail" busy={busy === 'gmail'} onPress={() => run('gmail', () => api('DELETE', '/gmail'))} style={{ alignSelf: 'flex-start' }} />
          </>
        ) : me.live.gmail ? <Button label="Sambungkan Gmail" busy={busy === 'gmail'} onPress={connect} style={{ alignSelf: 'flex-start' }} />
          : <Banner>Gmail belum dikonfigurasi di server. Lamaran memakai kotak keluar simulasi.</Banner>}
      </Sheet>
      <Sheet>
        <Txt v="heading">Notifikasi perangkat</Txt>
        <Txt tone="soft">{push ? pushText[push] : 'Memeriksa'}</Txt>
        {push === 'off' ? <Button label="Aktifkan notifikasi" busy={busy === 'push'} onPress={() => run('push', async () => setPush(await enablePush(me.push_key)))} style={{ alignSelf: 'flex-start' }} /> : null}
      </Sheet>
      <WhatsApp key={me.phone} me={me} />
      <Sheet>
        <Txt v="heading">Layanan yang dipakai</Txt>
        {services.map(([name, live, real, fake]) => (
          <View key={name} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.m }}>
            <Txt v="small" style={{ flexShrink: 1 }}>{name}</Txt>
            <Txt v="label" tone={live ? 'good' : 'soft'}>{live ? real : fake}</Txt>
          </View>
        ))}
      </Sheet>
      <Sheet>
        <Txt v="heading">Hapus data</Txt>
        <Txt tone="soft">Menghapus dokumen, profil, riwayat lamaran, dan sambungan Gmail dari server. Email yang sudah terkirim tidak bisa ditarik.</Txt>
        {confirming ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
            <Button kind="danger" label="Hapus permanen" busy={busy === 'delete'} onPress={() => run('delete', async () => {
              await api('DELETE', '/me');
              await forgetToken();
              say('Semua data dihapus');
              router.replace('/');
            })} />
            <Button kind="plain" label="Batal" disabled={!!busy} onPress={() => setConfirming(false)} />
          </View>
        ) : <Button kind="danger" label="Hapus semua data" onPress={() => setConfirming(true)} style={{ alignSelf: 'flex-start' }} />}
      </Sheet>
    </Page>
  );
}
