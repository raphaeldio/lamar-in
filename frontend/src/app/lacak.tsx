import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { Copy, ExternalLink } from '@/components/icons';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { Button, Chip, focusRing, Loading, Page, Sheet, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { STATUS, when } from '@/lib/format';
import { useAction, useData, useStore } from '@/lib/store';
import type { AppStatus, TrackedApplication } from '@/lib/types';
import { mark, radius, space, useTheme } from '@/theme';

const FILTERS: { key: string; label: string; match: AppStatus[] | null }[] = [
  { key: 'all', label: 'Semua', match: null },
  { key: 'todo', label: 'Perlu tindakan', match: ['manual', 'failed', 'unknown'] },
  { key: 'wait', label: 'Menunggu', match: ['sending', 'sent', 'received'] },
  { key: 'next', label: 'Berlanjut', match: ['test', 'interview', 'offer'] },
  { key: 'closed', label: 'Belum lolos', match: ['rejected'] },
];

function Entry({ title, time, text, last, strong }: { title: string; time: number; text?: string; last: boolean; strong?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: space.m }}>
      <View style={{ width: 12, alignItems: 'center' }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, marginTop: 6, backgroundColor: strong ? t.good : t.pen }} />
        {last ? null : <View style={{ flex: 1, width: 2, backgroundColor: t.line, marginTop: 2 }} />}
      </View>
      <View style={{ flex: 1, paddingBottom: last ? 0 : space.l }}>
        <Txt v="label">{title}</Txt>
        <Txt v="small" tone="soft">{when(time)}</Txt>
        {text ? <Txt v="small" style={{ marginTop: 4 }}>{text}</Txt> : null}
      </View>
    </View>
  );
}

function Item({ app }: { app: TrackedApplication }) {
  const t = useTheme();
  const { say } = useStore();
  const { busy, run } = useAction();
  const [open, setOpen] = useState(app.status === 'manual');
  const status = STATUS[app.status];
  const wash = { good: t.goodWash, stamp: t.stampWash, pen: t.penWash, soft: t.sunk }[status.tone];
  const latest = app.replies[app.replies.length - 1];
  return (
    <Sheet style={{ padding: 0, gap: 0 }}>
      <Pressable
        accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open} onPress={() => setOpen(!open)}
        style={(s) => [{ padding: space.l, flexDirection: 'row', gap: space.m, alignItems: 'flex-start', borderRadius: radius.m }, focusRing(t, (s as { focused?: boolean }).focused)]}>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt v="strong">{app.job.title}</Txt>
          <Txt v="small" tone="soft">{app.job.company}</Txt>
          {!open && latest ? <Txt v="small">{latest.summary}</Txt> : null}
        </View>
        <View style={{ backgroundColor: wash, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}><Txt v="label" tone={status.tone}>{status.label}</Txt></View>
      </Pressable>
      {open ? (
        <View style={{ padding: space.l, paddingTop: 0, gap: space.l }}>
          {app.note ? <Txt v="small" tone={status.tone === 'stamp' ? 'stamp' : 'soft'}>{app.note}</Txt> : null}
          {app.sent_at ? (
            <View>
              <Entry title={app.provider === 'simulasi' ? 'Terkirim (simulasi)' : 'Terkirim lewat Gmail'} time={app.sent_at} last={!app.replies.length} />
              {app.replies.map((r, i) => (
                <Entry key={r.id} title={r.subject} time={r.created} text={r.body} last={i === app.replies.length - 1} strong={['interview', 'test', 'offer'].includes(r.category)} />
              ))}
            </View>
          ) : null}
          {app.status === 'manual' ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
              <Button kind="quiet" icon={Copy} label="Salin surat" onPress={() => { Clipboard.setStringAsync(app.body).then(() => say('Surat disalin')); }} />
              <Button kind="quiet" icon={ExternalLink} label="Buka situs" onPress={() => Linking.openURL(app.job.url)} />
              <Button kind="plain" label="Sudah saya kirim" busy={!!busy} onPress={() => run('done', () => api('POST', `/applications/${app.id}/done`))} />
            </View>
          ) : null}
        </View>
      ) : null}
    </Sheet>
  );
}

export default function Track() {
  const router = useRouter();
  const { data, error } = useData<TrackedApplication[]>('/applications');
  const [filter, setFilter] = useState('all');
  if (!data) return error ? <Page narrow><Sheet><Txt v="heading">Lamaran belum bisa dimuat</Txt><Txt tone="soft">{error.message}</Txt></Sheet></Page> : <Loading />;
  const match = FILTERS.find((f) => f.key === filter)?.match;
  const manual = data.filter((a) => a.status === 'manual').length;
  const shown = match ? data.filter((a) => match.includes(a.status)) : data;
  return (
    <Page narrow>
      <Txt v="title">Lacak lamaran</Txt>
      {data.length ? (
        <>
          {manual ? <Button label={`Kirim ${manual} lamaran lewat situs`} onPress={() => router.push('/kirim')} style={{ alignSelf: 'flex-start' }} /> : null}
          <View accessibilityRole="radiogroup" accessibilityLabel="Saring lamaran" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
            {FILTERS.map((f) => {
              const count = f.match ? data.filter((a) => f.match!.includes(a.status)).length : data.length;
              return count || f.key === filter ? <Chip key={f.key} label={`${f.label} ${count}`} selected={filter === f.key} onPress={() => setFilter(f.key)} /> : null;
            })}
          </View>
          <View {...mark({ list: '' })} style={{ gap: space.m }}>
            {shown.map((a) => <Item key={a.id} app={a} />)}
            {shown.length ? null : <Txt tone="soft">Tidak ada lamaran di kelompok ini.</Txt>}
          </View>
        </>
      ) : (
        <Sheet>
          <Txt v="heading">Belum ada lamaran</Txt>
          <Txt tone="soft">Setelah Anda mengirim lamaran, status dan balasan HR tampil di sini.</Txt>
          <Button label="Mulai mencari" onPress={() => router.navigate('/')} style={{ alignSelf: 'flex-start' }} />
        </Sheet>
      )}
    </Page>
  );
}
