import { usePathname, useRouter } from 'expo-router';
import { ArrowLeft, Home, ListChecks, Moon, Settings, Sun, WifiOff, X } from '@/components/icons';
import type { ReactNode } from 'react';
import { Pressable, View, type ViewStyle } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useInFlow } from '@/lib/nav';
import { useStore } from '@/lib/store';
import { BAR, font, mark, radius, space, useTheme, useThemeSwitch, useWide } from '@/theme';

import { focusRing, LensBar, Txt } from './ui';

const TABS = [
  { href: '/', label: 'Beranda', icon: Home },
  { href: '/lacak', label: 'Lacak', icon: ListChecks },
  { href: '/pengaturan', label: 'Pengaturan', icon: Settings },
] as const;

/** Tiga tab sama lebar, dengan penanda kaca yang meluncur ke tab aktif. */
function Tabs() {
  const t = useTheme();
  const wide = useWide();
  const path = usePathname();
  const router = useRouter();
  const inFlow = useInFlow();
  const at = TABS.findIndex(({ href }) => path === href || (href === '/' && inFlow));
  return (
    <View role="navigation" style={{ flexDirection: 'row', width: wide ? 408 : '100%', height: BAR - 12 }}>
      {at >= 0 ? (
        <View
          {...mark({ slide: '' })} pointerEvents="none"
          style={{ position: 'absolute', top: 0, bottom: 0, left: `${(at * 100) / TABS.length}%`, width: `${100 / TABS.length}%`, borderRadius: radius.pill, backgroundColor: t.penWash }} />
      ) : null}
      {TABS.map(({ href, label, icon: Icon }, i) => (
        <Pressable
          key={href} accessibilityRole="link" aria-current={i === at ? 'page' : undefined} onPress={() => router.navigate(href)}
          style={(s) => [{
            flex: 1, gap: wide ? space.s : 1, borderRadius: radius.pill, flexDirection: wide ? 'row' : 'column', alignItems: 'center', justifyContent: 'center',
          }, focusRing(t, (s as { focused?: boolean }).focused)]}>
          <Icon size={wide ? 18 : 20} color={i === at ? t.pen : t.soft} />
          <Txt v="label" tone={i === at ? 'pen' : 'soft'} style={wide ? undefined : { fontSize: 12, lineHeight: 15 }}>{label}</Txt>
        </Pressable>
      ))}
    </View>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const t = useTheme();
  const wide = useWide();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isDark, toggle } = useThemeSwitch();
  const { online, toast, dismiss } = useStore();
  const inFlow = useInFlow();
  // Pengguna baru belum punya tempat lain untuk dituju.
  const welcoming = usePathname() === '/kenalan';
  const top = insets.top + space.m;
  const float: ViewStyle = { position: 'absolute', left: 0, right: 0, paddingHorizontal: space.m, alignItems: 'center' };

  return (
    <View style={{ flex: 1 }}>
      <View role="main" style={{ flex: 1 }}>{children}</View>

      <View pointerEvents="box-none" style={[float, { top }]}>
        <LensBar style={{ width: '100%', maxWidth: 1056, height: BAR, paddingLeft: 20, paddingRight: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          {!wide && inFlow && !welcoming ? (
            <Pressable
              accessibilityRole="link" onPress={() => router.navigate('/')}
              style={(s) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }, focusRing(t, (s as { focused?: boolean }).focused)]}>
              <ArrowLeft size={18} color={t.pen} />
              <Txt v="label" tone="pen">Beranda</Txt>
            </Pressable>
          ) : (
            <Pressable accessibilityRole="link" accessibilityLabel="Lamarin, ke beranda" onPress={() => router.navigate('/')} style={(s) => focusRing(t, (s as { focused?: boolean }).focused)}>
              <Txt accessibilityRole="text" style={{ fontFamily: font.display, fontSize: 23, letterSpacing: -0.8 }}>Lamarin</Txt>
            </Pressable>
          )}
          {wide && !welcoming ? <Tabs /> : null}
          <Pressable
            accessibilityRole="button" accessibilityLabel={isDark ? 'Pakai tema terang' : 'Pakai tema gelap'} onPress={toggle} {...mark({ chip: '' })}
            style={(s) => [{ width: BAR - 12, height: BAR - 12, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: (s as { hovered?: boolean }).hovered ? t.penWash : 'transparent' }, focusRing(t, (s as { focused?: boolean }).focused)]}>
            {isDark ? <Sun size={20} color={t.ink} /> : <Moon size={20} color={t.ink} />}
          </Pressable>
        </LensBar>
      </View>

      {!wide && !inFlow ? (
        <View pointerEvents="box-none" style={[float, { bottom: insets.bottom + space.m }]}>
          <LensBar style={{ width: '100%', maxWidth: 420, height: BAR, padding: 6 }}><Tabs /></LensBar>
        </View>
      ) : null}

      {!online ? (
        <View pointerEvents="box-none" style={[float, { top: top + BAR + space.s }]}>
          <View accessibilityLiveRegion="polite" style={{ backgroundColor: t.solid, borderRadius: radius.pill, paddingVertical: space.s, paddingHorizontal: space.l, flexDirection: 'row', alignItems: 'center', gap: space.s }}>
            <WifiOff size={16} color={t.stamp} />
            <Txt v="small" style={{ flexShrink: 1 }}>Tidak terhubung ke server. Aplikasi akan menyambung lagi sendiri.</Txt>
          </View>
        </View>
      ) : null}

      {toast ? (
        <Animated.View
          key={toast.id} entering={FadeInDown.duration(260)} exiting={FadeOut.duration(150)}
          accessibilityRole="alert" accessibilityLiveRegion="assertive"
          style={{
            position: 'absolute', top: top + BAR + space.s, right: space.l, left: wide ? undefined : space.l, maxWidth: wide ? 400 : undefined,
            backgroundColor: toast.tone === 'error' ? t.stamp : t.ink, borderRadius: radius.m, padding: space.l, flexDirection: 'row', gap: space.m,
          }}>
          <View style={{ flexShrink: 1, flexGrow: 1, gap: 2 }}>
            <Txt v="strong" tone="solid">{toast.title}</Txt>
            {toast.body ? <Txt v="small" tone="solid" numberOfLines={3}>{toast.body}</Txt> : null}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Tutup pesan" onPress={dismiss} hitSlop={12}><X size={18} color={t.solid} /></Pressable>
        </Animated.View>
      ) : null}
    </View>
  );
}
