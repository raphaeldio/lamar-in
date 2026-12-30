import { Check } from '@/components/icons';
import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button, Page, Sheet, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useStore } from '@/lib/store';
import type { Session } from '@/lib/types';
import { mark, space, useTheme } from '@/theme';

const GROUPS: { title: string; nodes: [string, string][] }[] = [
  { title: 'Membaca dokumen Anda', nodes: [['parse_documents', 'Membaca dokumen']] },
  { title: 'Mencari pekerjaan yang cocok', nodes: [['search_jobs', 'Mencari lowongan'], ['score_jobs', 'Menilai kecocokan'], ['personalize', 'Menyesuaikan dengan Anda']] },
  { title: 'Menulis lamaran', nodes: [['draft_applications', 'Menulis lamaran']] },
  { title: 'Mengirim lamaran', nodes: [['send_applications', 'Mengirim lamaran'], ['notify', 'Merangkum hasil']] },
];
const AFTER: Record<string, string> = { confirm_profile: 'search_jobs', select_jobs: 'draft_applications', paywall: 'draft_applications', approve: 'send_applications' };

export function Running({ session, aside }: { session: Session; aside: ReactNode }) {
  const t = useTheme();
  const { progress } = useStore();
  const live = progress[session.id];
  const step = AFTER[session.step] ?? (session.step || 'parse_documents');
  const group = GROUPS.find((g) => g.nodes.some(([n]) => n === (live?.node ?? step))) ?? GROUPS[0];
  const node = live && group.nodes.some(([n]) => n === live.node) ? live.node : step;
  const current = Math.max(0, group.nodes.findIndex(([n]) => n === node));
  return (
    <Page aside={aside}>
      <Txt v="title">{group.title}</Txt>
      <Sheet style={{ gap: space.xl, padding: space.xl }}>
        <View style={{ height: 4, borderRadius: 2, backgroundColor: t.line, overflow: 'hidden' }}>
          <View {...mark({ beam: '' })} style={{ width: '30%', height: 4, borderRadius: 2, backgroundColor: t.pen }} />
        </View>
        <View accessibilityLiveRegion="polite" style={{ gap: space.l }}>
          {group.nodes.map(([name, label], i) => (
            <View key={name} style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, opacity: i > current ? 0.5 : 1 }}>
              <View style={{ width: 24, alignItems: 'center' }}>
                {i < current ? <Check size={20} color={t.good} /> : i === current ? <ActivityIndicator size="small" color={t.pen} />
                  : <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.line }} />}
              </View>
              <Txt v={i === current ? 'strong' : 'body'}>{label}</Txt>
              {i === current && live?.node === name && live.detail ? <Txt v="small" tone="soft">{live.detail}</Txt> : null}
            </View>
          ))}
        </View>
      </Sheet>
      <Txt v="small" tone="soft">Anda boleh menutup halaman ini. Pekerjaan tetap berjalan dan tersimpan.</Txt>
    </Page>
  );
}

export function Failed({ session, aside }: { session: Session; aside: ReactNode }) {
  const { busy, run } = useAction();
  return (
    <Page aside={aside}>
      <Txt v="title">Agent berhenti di tengah jalan</Txt>
      <Sheet>
        <Txt>{session.error}</Txt>
        <Button label="Coba lagi" busy={!!busy} onPress={() => run('retry', () => api('POST', `/sessions/${session.id}/retry`))} style={{ alignSelf: 'flex-start' }} />
      </Sheet>
    </Page>
  );
}
