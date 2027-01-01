import * as Clipboard from 'expo-clipboard';
import { type ReactNode, useState } from 'react';
import { Linking, View } from 'react-native';

import { Check, Copy, ExternalLink } from '@/components/icons';
import { Button, Fold, Sheet, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useStore } from '@/lib/store';
import type { Application } from '@/lib/types';
import { space, useTheme } from '@/theme';

function Step({ n, text, done, children }: { n: number; text: string; done: boolean; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.m }}>
      <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? t.good : t.penWash }}>
        {done ? <Check size={16} color={t.solid} /> : <Txt v="label" tone="pen">{n}</Txt>}
      </View>
      <Txt style={{ flexGrow: 1, flexShrink: 1, flexBasis: 150 }}>{text}</Txt>
      {children}
    </View>
  );
}

function One({ app, position, total, onLater }: { app: Application; position: number; total: number; onLater: () => void }) {
  const { say, fail } = useStore();
  const { busy, run } = useAction();
  const [copied, setCopied] = useState(false);
  const [opened, setOpened] = useState(false);
  const copy = () => { Clipboard.setStringAsync(app.body).then((ok) => { if (ok) { setCopied(true); say('Surat disalin'); } else say('Surat tidak bisa disalin', 'Buka isi surat di bawah, lalu salin sendiri.', 'error'); }).catch(fail); };
  const open = () => { setOpened(true); Linking.openURL(app.job.url).catch(fail); };
  return (
    <>
      <Sheet style={{ gap: space.l }}>
        <View style={{ gap: 2 }}>
          <Txt v="label" tone="soft">Lamaran {position} dari {total}</Txt>
          <Txt v="heading">{app.job.title}</Txt>
          <Txt tone="soft">{app.job.company}</Txt>
        </View>
        <Step n={1} text="Salin surat lamaran" done={copied}><Button kind={copied ? 'quiet' : 'primary'} icon={Copy} label={copied ? 'Salin lagi' : 'Salin surat'} onPress={copy} /></Step>
        <Step n={2} text="Tempel di formulir perusahaan, lalu kirim" done={opened}><Button kind={copied && !opened ? 'primary' : 'quiet'} icon={ExternalLink} label="Buka situs" onPress={open} /></Step>
        <Step n={3} text="Tandai supaya tercatat di Lacak" done={false}><Button kind={opened ? 'primary' : 'quiet'} icon={Check} label="Sudah saya kirim" busy={!!busy} onPress={() => run('done', () => api('POST', `/applications/${app.id}/done`))} /></Step>
        <Button kind="plain" label="Nanti saja" disabled={!!busy} onPress={onLater} style={{ alignSelf: 'flex-start', marginLeft: -space.s }} />
      </Sheet>
      <Fold title="Isi surat" summary={app.subject}><Txt selectable>{app.body}</Txt></Fold>
    </>
  );
}

/** Lamaran lewat situs perusahaan, dipandu satu per satu. `apps` hanya berisi yang belum dikirim. */
export function Guide({ apps }: { apps: Application[] }) {
  const [total] = useState(apps.length);
  const [later, setLater] = useState<string[]>([]);
  const left = apps.filter((a) => !later.includes(a.id));
  if (!left.length) {
    return (
      <Sheet>
        <Txt v="heading">{apps.length} lamaran Anda tunda</Txt>
        <Txt tone="soft">Suratnya tetap tersimpan. Lanjutkan kapan saja dari beranda.</Txt>
        <Button kind="quiet" label="Lanjutkan sekarang" onPress={() => setLater([])} style={{ alignSelf: 'flex-start' }} />
      </Sheet>
    );
  }
  return <One key={left[0].id} app={left[0]} position={Math.max(1, total - left.length + 1)} total={Math.max(total, apps.length)} onLater={() => setLater([...later, left[0].id])} />;
}
