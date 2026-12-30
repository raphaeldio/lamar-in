import { useLocalSearchParams, useRouter } from 'expo-router';

import { KartuKarier, type Stamp } from '@/components/KartuKarier';
import { Button, Loading, Page, Sheet, Txt } from '@/components/ui';
import { number } from '@/lib/format';
import { useData, useStore } from '@/lib/store';
import type { Session } from '@/lib/types';
import { useScene } from '@/lib/scene';
import { Done, Drafts } from '@/steps/Drafts';
import { Paywall } from '@/steps/Paywall';
import { Results } from '@/steps/Results';
import { Review } from '@/steps/Review';
import { Failed, Running } from '@/steps/Running';
import { Upload } from '@/steps/Upload';
import { useWide } from '@/theme';

function Card({ session }: { session: Session }) {
  const wide = useWide();
  const { me } = useStore();
  const { profile, query, results, applications } = session;
  const strong = results?.filter((r) => r.strong).length ?? 0;
  const sent = applications.filter((a) => a.sent_at).length;
  const stamps: Stamp[] = [];
  if (profile) stamps.push({ label: 'Terbaca', tilt: -5 });
  if (strong) stamps.push({ label: `${strong} cocok`, tilt: 4 });
  if (sent) stamps.push({ label: `${sent} terkirim`, tilt: -3 });
  return (
    <KartuKarier
      compact={!wide} number={session.id.slice(0, 6).toUpperCase()} name={profile?.name} title={profile?.headline} stamps={stamps}
      lines={profile && wide ? [
        { label: 'Mencari', value: query ? [query.title, query.city].filter(Boolean).join(', ') : 'Belum ditentukan' },
        { label: 'Pengalaman', value: `${number(profile.years_experience)} tahun` },
        { label: 'Keterampilan', value: profile.skills.length ? `${profile.skills.slice(0, 4).map((s) => s.name).join(', ')}${profile.skills.length > 4 ? ` +${profile.skills.length - 4}` : ''}` : 'Belum ada' },
        { label: 'Dibaca oleh', value: me?.live.ai ? 'Gemini' : 'Simulasi' },
      ] : []}
    />
  );
}

/** Ketinggian matahari untuk tiap tahap. */
const LEVEL: Record<string, number> = { parse_documents: 0.16, confirm_profile: 0.34, select_jobs: 0.6, paywall: 0.68, approve: 0.78 };

export default function SessionScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { data: s, error } = useData<Session>(id && /^[a-z0-9]+$/i.test(id) ? `/sessions/${id}` : null);

  const level = s?.status === 'done' ? 1 : s?.status === 'collecting' || !s ? 0.1 : LEVEL[s.step] ?? 0.16;
  useScene(level, s?.status === 'running' ? 1 : 0);

  if (!s) {
    if (id && !error) return <Loading />;
    return (
      <Page narrow>
        <Sheet>
          <Txt v="heading">Pencarian tidak bisa dibuka</Txt>
          <Txt tone="soft">{error?.message ?? 'Tautannya tidak lengkap.'}</Txt>
          <Button label="Ke beranda" onPress={() => router.replace('/')} style={{ alignSelf: 'flex-start' }} />
        </Sheet>
      </Page>
    );
  }

  const aside = <Card session={s} />;
  if (s.status === 'collecting' || (s.status === 'error' && !s.profile)) return <Upload session={s} />;
  if (s.status === 'error') return <Failed session={s} aside={aside} />;
  if (s.status === 'running') return <Running session={s} aside={aside} />;
  if (s.status === 'done') return <Done session={s} aside={aside} />;
  // Kunci ini mengosongkan pilihan lama setelah pencarian diulang.
  if (s.step === 'select_jobs') return <Results key={JSON.stringify(s.query)} session={s} aside={aside} />;
  if (s.step === 'confirm_profile') return <Review session={s} aside={aside} />;
  if (s.step === 'paywall') return <Paywall session={s} aside={aside} />;
  return <Drafts session={s} aside={aside} />;
}
