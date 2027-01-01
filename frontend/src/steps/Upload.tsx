import { Award, FileText, FolderOpen, type LucideIcon, Plus, Trash2 } from '@/components/icons';
import { Pressable, View } from 'react-native';

import { Banner, Button, focusRing, Page, Sheet, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { pickFiles, sendFiles } from '@/lib/files';
import { useAction, useStore } from '@/lib/store';
import type { Doc, Session } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

const KINDS: { kind: Doc['kind']; title: string; hint: string; icon: LucideIcon }[] = [
  { kind: 'cv', title: 'CV', hint: 'Riwayat kerja dan pendidikan', icon: FileText },
  { kind: 'certificate', title: 'Sertifikat', hint: 'Pelatihan atau kompetensi', icon: Award },
  { kind: 'portfolio', title: 'Portofolio', hint: 'Contoh hasil kerja', icon: FolderOpen },
];

function size(bytes: number) {
  return bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

export function Upload({ session }: { session: Session }) {
  const t = useTheme();
  const { me } = useStore();
  const { busy, run } = useAction();
  const url = `/sessions/${session.id}`;

  const failed = session.status === 'error';
  const read = () => api('POST', `${url}/${failed ? 'retry' : 'start'}`);
  // CV langsung dibaca begitu dipilih. Berkas lain bisa ditambahkan setelahnya.
  const pick = (kind: Doc['kind']) => run(kind, async () => {
    const assets = await pickFiles(kind !== 'cv');
    if (!assets) return;
    await sendFiles(session.id, kind, assets);
    if (kind === 'cv') await read();
  });

  return (
    <Page narrow footer={
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: space.s }}>
        {session.documents.length === 0 ? (
          <Button kind="quiet" label="Pakai CV contoh" busy={busy === 'sample'} disabled={!!busy} onPress={() => run('sample', async () => { await api('POST', `${url}/sample`); await read(); })} style={{ flexShrink: 1 }} />
        ) : null}
        <Button
          label="Baca dokumen" busy={busy === 'start'} disabled={!session.documents.length || !!busy} style={{ flexShrink: 1 }}
          onPress={() => run('start', read)}
        />
      </View>}>
      <View style={{ gap: space.s }}>
        <Txt v="title">Unggah dokumen Anda</Txt>
        <Txt tone="soft">CV langsung dibaca begitu dipilih. PDF, JPG, atau PNG, maksimal 10 MB per berkas.</Txt>
      </View>
      {failed && session.error ? <Banner tone="stamp">{session.error}</Banner> : null}
      <View style={{ gap: space.m }}>
        {KINDS.map(({ kind, title, hint, icon: Icon }) => {
          const docs = session.documents.filter((d) => d.kind === kind);
          return (
            <Sheet key={kind} style={{ gap: space.s }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
                <Icon size={22} color={t.pen} />
                <View style={{ flex: 1 }}>
                  <Txt v="strong">{title}</Txt>
                  <Txt v="small" tone="soft">{hint}</Txt>
                </View>
                <Button kind="quiet" icon={Plus} label="Pilih" hint={`Pilih berkas ${title}`} busy={busy === kind} disabled={!!busy} onPress={() => pick(kind)} />
              </View>
              {docs.map((d) => (
                <View key={d.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.s, backgroundColor: t.sunk, borderRadius: radius.s, paddingLeft: space.m }}>
                  <Txt v="small" numberOfLines={1} style={{ flex: 1 }}>{d.filename}</Txt>
                  <Txt v="small" tone="soft">{size(d.size)}</Txt>
                  <Pressable
                    accessibilityRole="button" accessibilityLabel={`Hapus ${d.filename}`} disabled={!!busy}
                    onPress={() => run('remove', () => api('DELETE', `${url}/documents/${d.id}`))}
                    style={(s) => [{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, focusRing(t, (s as { focused?: boolean }).focused)]}>
                    <Trash2 size={18} color={t.soft} />
                  </Pressable>
                </View>
              ))}
            </Sheet>
          );
        })}
      </View>
      {me && !me.live.ai ? <Banner>Mode simulasi membaca PDF berisi teks. Foto dan hasil pindai memerlukan Gemini.</Banner> : null}
    </Page>
  );
}
