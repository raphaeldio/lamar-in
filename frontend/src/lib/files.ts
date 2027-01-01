import * as DocumentPicker from 'expo-document-picker';
import { Platform } from 'react-native';

import { api } from './api';
import type { Doc } from './types';

type Asset = DocumentPicker.DocumentPickerAsset;

/** Null bila pengguna menutup pemilih berkas. */
export async function pickFiles(multiple = false): Promise<Asset[] | null> {
  const picked = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/png', 'image/jpeg'], multiple });
  return picked.canceled ? null : picked.assets;
}

export async function sendFiles(sessionId: string, kind: Doc['kind'], assets: Asset[]): Promise<void> {
  for (const asset of assets) {
    const form = new FormData();
    form.append('kind', kind);
    if (Platform.OS === 'web' && asset.file) form.append('file', asset.file);
    else form.append('file', { uri: asset.uri, name: asset.name, type: asset.mimeType ?? 'application/pdf' } as unknown as Blob);
    await api('POST', `/sessions/${sessionId}/documents`, form);
  }
}
