import { type ReactNode, useEffect, useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';

import { Banner, Button, focusRing, Page, Sheet, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { rupiah } from '@/lib/format';
import { useAction, useStore } from '@/lib/store';
import type { Payment, Product, Session } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

const PRODUCTS: Record<Product, { name: string; text: string }> = {
  apply_all: { name: 'Apply semua', text: 'Lamar semua lowongan terpilih dalam pencarian ini' },
  simulator: { name: 'Simulator kehidupan', text: 'Bandingkan lowongan dan jalani ceritanya' },
  bundle: { name: 'Keduanya', text: 'Apply semua dan simulator untuk pencarian ini' },
};

export function PayOptions({ sessionId, products, onPaid }: { sessionId: string; products: Product[]; onPaid: () => void | Promise<void> }) {
  const t = useTheme();
  const { me, say } = useStore();
  const { busy, run } = useAction();
  const [product, setProduct] = useState<Product>(products[0]);
  const [pending, setPending] = useState<Payment | null>(null);

  const settle = async (p: Payment) => {
    if (p.status === 'paid') {
      setPending(null);
      say('Pembayaran diterima', `${PRODUCTS[p.product].name} aktif untuk pencarian ini.`);
      await onPaid();
    } else if (p.status === 'failed') {
      setPending(null);
      say('Pembayaran tidak selesai', 'Pilih lagi untuk membuat pembayaran baru.', 'error');
    }
  };

  // Selama halaman Midtrans terbuka, status ditanyakan ke server kita secara berkala.
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => {
      api<Payment>('GET', `/payments/${pending.id}`).then(settle).catch(() => undefined);
    }, 4000);
    return () => clearInterval(timer);
  });

  const pay = () => {
    // Tab dibuka saat klik supaya tidak diblokir browser.
    const tab = me?.live.payment && Platform.OS === 'web' ? window.open('', '_blank') : null;
    run('pay', async () => {
      try {
        const p = await api<Payment>('POST', '/payments', { session_id: sessionId, product });
        if (p.redirect_url) {
          if (tab) { tab.opener = null; tab.location.href = p.redirect_url; } else await Linking.openURL(p.redirect_url);
          setPending(p);
        } else {
          await settle(await api<Payment>('POST', `/payments/${p.id}/simulate`));
        }
      } catch (e) {
        tab?.close();
        throw e;
      }
    });
  };

  if (pending) {
    return (
      <View style={{ gap: space.m }}>
        <Banner>Selesaikan pembayaran di tab Midtrans. Halaman ini berlanjut sendiri setelah pembayaran masuk.</Banner>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          <Button kind="quiet" label="Buka lagi halaman bayar" onPress={() => Linking.openURL(pending.redirect_url)} />
          <Button kind="plain" label="Ganti pilihan" onPress={() => setPending(null)} />
        </View>
      </View>
    );
  }
  return (
    <View style={{ gap: space.m }}>
      <View accessibilityRole="radiogroup" accessibilityLabel="Pilihan pembayaran" style={{ gap: space.s }}>
        {products.map((p) => {
          const on = p === product;
          return (
            <Pressable
              key={p} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} onPress={() => setProduct(p)}
              style={(s) => [{ flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.l, borderRadius: radius.s, borderWidth: 2, borderColor: on ? t.pen : t.line, backgroundColor: on ? t.penWash : 'transparent' }, focusRing(t, (s as { focused?: boolean }).focused)]}>
              <View style={{ flex: 1 }}>
                <Txt v="strong">{PRODUCTS[p].name}</Txt>
                <Txt v="small" tone="soft">{PRODUCTS[p].text}</Txt>
              </View>
              <Txt v="strong">{me ? rupiah(me.prices[p]) : ''}</Txt>
            </Pressable>
          );
        })}
      </View>
      <Button label={me ? `Bayar ${rupiah(me.prices[product])}` : 'Bayar'} busy={busy === 'pay'} disabled={!me} onPress={pay} />
      <Txt v="small" tone="soft">{me?.live.payment ? 'Memakai Midtrans sandbox. Tidak ada uang sungguhan yang berpindah.' : 'Pembayaran simulasi. Tidak ada uang yang ditagih.'}</Txt>
    </View>
  );
}

export function Paywall({ session, aside }: { session: Session; aside: ReactNode }) {
  const { me } = useStore();
  const { busy, run } = useAction();
  const answer = (action: 'paid' | 'back') => api('POST', `/sessions/${session.id}/resume`, { step: 'paywall', value: { action } });
  const limit = me?.limits.free_apply ?? 5;
  return (
    <Page aside={aside}>
      <View style={{ gap: space.s }}>
        <Txt v="title">Lamar semuanya sekaligus</Txt>
        <Txt tone="soft">Anda memilih lebih dari {limit} lowongan. Bayar sekali untuk pencarian ini, atau kembali dan pilih {limit} secara gratis.</Txt>
      </View>
      <Sheet>
        {session.entitled.apply_all
          ? <Button label="Lanjut menulis lamaran" busy={busy === 'paid'} onPress={() => run('paid', () => answer('paid'))} />
          : <PayOptions sessionId={session.id} products={session.entitled.simulator ? ['apply_all'] : ['apply_all', 'bundle']} onPaid={async () => { await answer('paid'); }} />}
      </Sheet>
      <Button kind="plain" label={`Kembali dan pilih ${limit} gratis`} busy={busy === 'back'} onPress={() => run('back', () => answer('back'))} style={{ alignSelf: 'flex-start' }} />
    </Page>
  );
}
