import type { AppStatus, Job, WorkMode } from './types';

const id = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });

export const rupiah = (n: number) => `${n < 0 ? '-' : ''}Rp${id.format(Math.abs(Math.round(n)))}`;

/** Ringkas: Rp12,5 jt */
export function short(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (a >= 1e9) return `${sign}Rp${id.format(a / 1e9)} M`;
  if (a >= 1e6) return `${sign}Rp${id.format(a / 1e6)} jt`;
  if (a >= 1e3) return `${sign}Rp${id.format(a / 1e3)} rb`;
  return `${sign}Rp${id.format(a)}`;
}

export const number = (n: number) => id.format(n);

export const MODE: Record<WorkMode, string> = { '': 'Apa saja', onsite: 'Di kantor', hybrid: 'Hybrid', remote: 'Remote' };

export function salary(job: Job): string {
  if (job.salary_min && job.salary_max) return `${id.format(job.salary_min / 1e6)}–${id.format(job.salary_max / 1e6)} jt per bulan`;
  return job.salary_text || 'Gaji tidak dicantumkan';
}

/** Papan karier resmi tempat iklan asli dimuat. */
export const SOURCE: Record<string, string> = { greenhouse: 'Greenhouse', lever: 'Lever', smartrecruiters: 'SmartRecruiters', ashby: 'Ashby' };
/** Iklan yang ditempel pengguna sendiri. */
export const isOwn = (job: Job) => job.source === 'tempel';
export const isReal = (job: Job) => job.source !== 'contoh' && !isOwn(job);

export function place(job: Job): string {
  return [job.city, job.work_mode ? MODE[job.work_mode] : ''].filter(Boolean).join(', ');
}

export function when(seconds: number): string {
  return new Date(seconds * 1000).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export type Tone = 'good' | 'stamp' | 'pen' | 'soft';
export const STATUS: Record<AppStatus, { label: string; tone: Tone }> = {
  draft: { label: 'Draf', tone: 'soft' }, skipped: { label: 'Dilewati', tone: 'soft' },
  sending: { label: 'Sedang dikirim', tone: 'pen' }, sent: { label: 'Terkirim', tone: 'pen' },
  received: { label: 'Diterima HR', tone: 'pen' }, test: { label: 'Tes', tone: 'good' },
  interview: { label: 'Wawancara', tone: 'good' }, offer: { label: 'Penawaran', tone: 'good' },
  rejected: { label: 'Belum lolos', tone: 'soft' }, manual: { label: 'Perlu tindakan', tone: 'stamp' },
  failed: { label: 'Gagal terkirim', tone: 'stamp' }, unknown: { label: 'Perlu dicek', tone: 'stamp' },
};
