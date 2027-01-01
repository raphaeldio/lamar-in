import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { Button, Loading, Page, Sheet, Txt } from '@/components/ui';
import { useData } from '@/lib/store';
import type { TrackedApplication } from '@/lib/types';
import { Guide } from '@/steps/Guide';
import { space } from '@/theme';

/** Semua lamaran yang masih harus dikirim sendiri lewat situs perusahaan. */
export default function SendByHand() {
  const router = useRouter();
  const { data, error } = useData<TrackedApplication[]>('/applications');
  if (!data) return error ? <Page narrow><Sheet><Txt v="heading">Lamaran belum bisa dimuat</Txt><Txt tone="soft">{error.message}</Txt></Sheet></Page> : <Loading />;
  const apps = data.filter((a) => a.status === 'manual');
  return (
    <Page narrow>
      <View style={{ gap: space.s }}>
        <Txt v="title">{apps.length ? 'Kirim lewat situs perusahaan' : 'Semua lamaran sudah dikirim'}</Txt>
        <Txt tone="soft">{apps.length ? 'Perusahaan ini hanya menerima lamaran lewat formulirnya. Suratnya sudah siap.' : 'Statusnya bisa Anda lihat di Lacak.'}</Txt>
      </View>
      {apps.length ? <Guide apps={apps} /> : <Button label="Ke beranda" onPress={() => router.navigate('/')} style={{ alignSelf: 'flex-start' }} />}
    </Page>
  );
}
