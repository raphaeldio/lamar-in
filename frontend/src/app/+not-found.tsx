import { useRouter } from 'expo-router';

import { Button, Page, Sheet, Txt } from '@/components/ui';

export default function NotFound() {
  const router = useRouter();
  return (
    <Page narrow>
      <Sheet>
        <Txt v="title">Halaman ini tidak ada</Txt>
        <Txt tone="soft">Tautannya mungkin salah ketik atau sudah berubah.</Txt>
        <Button label="Ke beranda" onPress={() => router.replace('/')} style={{ alignSelf: 'flex-start' }} />
      </Sheet>
    </Page>
  );
}
