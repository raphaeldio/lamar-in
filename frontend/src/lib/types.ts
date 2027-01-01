export type Step = '' | 'confirm_profile' | 'select_jobs' | 'paywall' | 'approve' | 'done' | (string & {});
export type WorkMode = '' | 'onsite' | 'hybrid' | 'remote';
export type Product = 'apply_all' | 'simulator' | 'bundle';

export interface Profile {
  name: string; headline: string; email: string; phone: string; city: string; education: string;
  /** Untuk biodata di surat. Kosong pada profil lama. */
  birth?: string; gender?: string; address?: string; marital_status?: string;
  years_experience: number;
  skills: { name: string; evidence: string }[];
  experiences: { title: string; company: string; period: string; summary: string }[];
  certificates: { name: string; issuer: string }[];
  portfolio: string[];
}
export interface Query { title: string; city: string; work_mode: WorkMode; min_salary: number }
export interface Job {
  id: string; title: string; company: string; city: string; work_mode: WorkMode;
  salary_min: number | null; salary_max: number | null; salary_text?: string; min_years: number | null;
  skills: string[]; description: string; email: string; url: string; source: string;
  /** Hanya pada iklan yang ditempel: isinya menyebut biaya atau transfer. */
  asks_fee?: boolean;
}
export interface Fit {
  /** null bila iklan terlalu sedikit memuat data yang penting bagi pengguna. */
  score: number | null; reasons: string[]; cautions: string[];
  parts: { label: string; weight: number; value: number | null }[];
}
export interface Answers {
  top: '' | 'pay' | 'place' | 'growth' | 'balance' | 'field'; trade: '' | 'pay' | 'balance';
  work_mode: WorkMode; industries: string[]; tone: '' | 'formal' | 'warm' | 'brief';
}
export interface Preferences {
  enabled: boolean; active: boolean; onboarded: boolean; answers: Answers | null;
  weights: { key: string; label: string; share: number; answered: boolean; shift: number }[];
  signals: { id: string; note: string; created: number }[];
  tone: { value: Answers['tone']; source: '' | 'answer' | 'behavior' }; industries: string[];
}
export interface Result {
  fit?: Fit | null;
  job: Job; score: number; strong: boolean; reasons: string[]; gaps: string[];
  parts: { skills: number; experience: number; credentials: number; preferences: number };
}
export type AppStatus = 'draft' | 'skipped' | 'sending' | 'sent' | 'manual' | 'failed' | 'unknown'
  | 'received' | 'interview' | 'test' | 'rejected' | 'offer';
export interface Application {
  id: string; job: Job; score: number; subject: string; body: string; status: AppStatus;
  provider: string; note: string; sent_at: number | null;
}
export interface Reply { id: string; sender: string; subject: string; body: string; category: string; summary: string; created: number }
export type TrackedApplication = Application & { session_id: string; replies: Reply[] };
export interface Doc { id: string; kind: 'cv' | 'certificate' | 'portfolio'; filename: string; mime: string; size: number }
export interface Session {
  id: string; status: 'collecting' | 'running' | 'waiting' | 'error' | 'done'; step: Step; error: string | null;
  profile: Profile | null; query: Query | null; results: Result[] | null; created: number;
  documents: Doc[]; applications: Application[]; entitled: { apply_all: boolean; simulator: boolean };
  /** Tercentang saat hasil dibuka, dan saran posisi lain bila tidak ada yang lolos batas. */
  preselected: string[]; suggestions: string[];
}
export interface SessionSummary { id: string; status: Session['status']; step: Step; query: Query | null; created: number; applied: number; ready: number }
export interface Me {
  name: string; phone: string; wa_opt_in: boolean; gmail: string | null;
  limits: { free_apply: number; threshold: number }; prices: Record<Product, number>;
  all_free: boolean; push_key: string; demo_redirect: boolean;
  live: { ai: boolean; jobs: boolean; gmail: boolean; whatsapp: boolean; payment: boolean };
}
export interface Payment { id: string; product: Product; amount: number; status: 'pending' | 'paid' | 'failed'; provider: string; redirect_url: string }
export interface Scenario {
  job_id: string; salary: number; rent: number; living: number; transport: number;
  commute_minutes: number; office_days: number; hours_week: number; growth_pct: number;
}
export interface Common { years: number; initial_savings: number; family_support: number; inflation_pct: number }
export interface Projection {
  job_id: string; points: { year: number; savings: number }[]; monthly_left: number;
  free_hours: number; stress: number; career: number; commute_hours_month: number;
}
export interface Effects { savings: number; income_pct: number; free_hours: number; stress: number; career: number }
export interface Chapter { title: string; text: string; picked: number | null; choices: { label: string; effects: Effects }[] }
export interface Simulation {
  id: string; session_id: string; scenarios: Scenario[]; common: Common; jobs: Job[]; projections: Projection[];
  story: { job_id: string; chapters: Chapter[]; finished: boolean; outlook: Projection } | null;
}
export interface Notice { id: number; payload: { title: string; body: string }; created: number }
