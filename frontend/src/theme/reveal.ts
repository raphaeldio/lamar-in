import type { GestureResponderEvent } from 'react-native';

/** Animasi pergantian tema hanya ada di web. */
export function reveal(apply: () => void, _event: GestureResponderEvent) {
  apply();
}
