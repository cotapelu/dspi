import {
  credentialKey,
  credentialRef,
  type CredentialProvider,
  type CredentialRecord,
} from '@deepseek-ai/dsh-credentials';
import { formatDuration } from './format.ts';

// Constants for magic numbers
const SECONDS_IN_WEEK = 604800;
const PERCENT_MAX = 100;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const REQUEST_TIMEOUT_MS = 10000;

export interface AccountLimits {
  plan?: string;
  credits?: string;
  usage?: { name: string; value: string }[];
  windows: { name: string; left: number; resetsAt?: number }[];
  unavailable?: string;
}

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function parseLimits(value: unknown): AccountLimits {
  const data = object(value);
  const rate = object(data.rate_limit);
  const windows: AccountLimits['windows'] = [];
  for (const key of ['primary_window', 'secondary_window']) {
    const parsed = parseRateWindow(object(rate[key]));
    if (parsed) windows.push(parsed);
  }
  const credits = object(data.credits);
  return {
    plan: typeof data.plan_type === 'string' ? data.plan_type : undefined,
    credits:
      credits.unlimited === true
        ? 'Unlimited'
        : typeof credits.balance === 'string' || typeof credits.balance === 'number'
          ? String(credits.balance)
          : undefined,
    windows,
  };
}

function parseRateWindow(
  window: Record<string, unknown>
): { name: string; left: number; resetsAt?: number } | undefined {
  const usedPercent = window.used_percent;
  const limitSeconds = window.limit_window_seconds;
  if (
    typeof usedPercent !== 'number' ||
    !Number.isFinite(usedPercent) ||
    typeof limitSeconds !== 'number' ||
    !Number.isFinite(limitSeconds) ||
    limitSeconds <= 0
  )
    return undefined;
  return {
    name:
      limitSeconds === SECONDS_IN_WEEK
        ? 'Weekly limit'
        : `${formatDuration(limitSeconds).replace(/ 0s$/, '')} limit`,
    left: Math.max(0, Math.min(PERCENT_MAX, PERCENT_MAX - usedPercent)),
    resetsAt:
      typeof window.reset_at === 'number' && Number.isFinite(window.reset_at) && window.reset_at > 0
        ? window.reset_at
        : undefined,
  };
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
function resetTime(value: unknown): number | undefined {
  const time = typeof value === 'string' ? Date.parse(value) / 1000 : undefined;
  return time !== undefined && Number.isFinite(time) && time > 0 ? time : undefined;
}

export function parseProviderUsage(provider: string, value: unknown): AccountLimits {
  if (provider === 'openai-codex') return parseLimits(value);
  if (provider === 'opencode-go') return parseOpencodeGo(value);
  if (provider === 'anthropic') return parseAnthropic(value);
  if (provider === 'deepseek' || provider === 'deepseek-official') return parseDeepseek(value);
  if (provider === 'openrouter') return parseOpenrouter(value);
  if (provider === 'kimi-coding') return parseKimiCoding(value);
  return { windows: [], usage: [] };
}

function parseOpencodeGo(value: unknown): AccountLimits {
  const data = object(value);
  const windows: AccountLimits['windows'] = [];
  const usage: { name: string; value: string }[] = [];
  const usageObj = object(data.usage);
  for (const [key, name] of [
    ['rolling', '5h limit'],
    ['weekly', 'Weekly limit'],
    ['monthly', 'Monthly limit'],
  ] as const) {
    const window = object(usageObj[key]);
    if (finite(window.percent))
      windows.push({
        name,
        left: Math.max(0, PERCENT_MAX - window.percent),
        resetsAt: resetTime(window.resetsAt),
      });
  }
  return { windows, usage };
}

function parseAnthropic(value: unknown): AccountLimits {
  const data = object(value);
  const windows: AccountLimits['windows'] = [];
  const usage: { name: string; value: string }[] = [];
  for (const [key, name] of [
    ['five_hour', '5h limit'],
    ['seven_day', 'Weekly limit'],
    ['seven_day_opus', 'Opus limit'],
    ['seven_day_sonnet', 'Sonnet limit'],
  ] as const) {
    const window = object(data[key]);
    if (finite(window.utilization))
      windows.push({
        name,
        left: Math.max(0, PERCENT_MAX - window.utilization),
        resetsAt: resetTime(window.resets_at),
      });
  }
  return { windows, usage };
}

function parseDeepseek(value: unknown): AccountLimits {
  const data = object(value);
  const windows: AccountLimits['windows'] = [];
  const usage: { name: string; value: string }[] = [];
  for (const item of Array.isArray(data.balance_infos) ? data.balance_infos : []) {
    const balance = object(item);
    if (
      (balance.currency === 'USD' || balance.currency === 'CNY') &&
      typeof balance.total_balance === 'string' &&
      /^\d+(?:\.\d+)?$/.test(balance.total_balance)
    )
      usage.push({
        name: 'Balance',
        value: `${balance.total_balance} ${balance.currency}`,
      });
  }
  return { windows, usage };
}

function parseOpenrouter(value: unknown): AccountLimits {
  const data = object(value);
  const windows: AccountLimits['windows'] = [];
  const usage: { name: string; value: string }[] = [];
  const usageObj = object(data.data);
  for (const [key, name] of [
    ['usage', 'Provider usage'],
    ['usage_daily', 'Daily usage'],
    ['usage_weekly', 'Weekly usage'],
    ['usage_monthly', 'Monthly usage'],
    ['limit', 'Budget'],
    ['limit_remaining', 'Budget left'],
  ] as const) {
    const amount = usageObj[key];
    if (finite(amount) && amount >= 0) usage.push({ name, value: `$${amount.toFixed(2)}` });
  }
  return { windows, usage };
}

function parseKimiCoding(value: unknown): AccountLimits {
  const data = object(value);
  const windows: AccountLimits['windows'] = [];
  const usage: { name: string; value: string }[] = [];
  const usageObj = object(data.usage);
  const weekly = parseKimiWeekly(usageObj);
  if (weekly) windows.push(weekly);
  for (const item of Array.isArray(data.limits) ? data.limits : []) {
    const parsed = parseKimiLimit(object(item));
    if (parsed) windows.push(parsed);
  }
  return { windows, usage };
}

function parseKimiWeekly(
  usageObj: Record<string, unknown>
): { name: string; left: number; resetsAt?: number } | undefined {
  const limit = Number(usageObj.limit);
  const used = Number(usageObj.used);
  if (
    typeof usageObj.limit === 'string' &&
    typeof usageObj.used === 'string' &&
    Number.isFinite(limit) &&
    limit > 0 &&
    Number.isFinite(used)
  )
    return {
      name: 'Weekly limit',
      left: Math.max(0, PERCENT_MAX - (used / limit) * PERCENT_MAX),
      resetsAt: resetTime(usageObj.resetTime),
    };
  return undefined;
}

function parseKimiLimit(
  entry: Record<string, unknown>
): { name: string; left: number; resetsAt?: number } | undefined {
  const window = object(entry.window);
  const detail = object(entry.detail);
  const limit = Number(detail.limit);
  const remaining = Number(detail.remaining);
  if (
    window.timeUnit === 'TIME_UNIT_MINUTE' &&
    finite(window.duration) &&
    typeof detail.limit === 'string' &&
    typeof detail.remaining === 'string' &&
    Number.isFinite(limit) &&
    limit > 0 &&
    Number.isFinite(remaining)
  )
    return {
      name: `${formatDuration(window.duration * 60).replace(/ 0s$/, '')} limit`,
      left: Math.max(0, (remaining / limit) * PERCENT_MAX),
      resetsAt: resetTime(detail.resetTime),
    };
  return undefined;
}

export async function readLimits(
  credentials: CredentialProvider,
  provider: string,
  signal?: AbortSignal,
  resolveBuiltinApiKey?: (
    provider: string,
    record: CredentialRecord | undefined
  ) => Promise<string | undefined>
): Promise<AccountLimits> {
  const endpoint = limitEndpoint(provider);
  if (!endpoint) return { windows: [], unavailable: 'Not reported by provider' };
  const resolved = await resolveApiKey(credentials, provider, resolveBuiltinApiKey);
  const key = resolved?.key;
  const accountId = resolved?.accountId;
  if (!key) {
    if (provider === 'anthropic' || provider === 'openai-codex')
      return { windows: [], unavailable: 'OAuth credentials required' };
    return { windows: [], unavailable: 'Account credential unavailable' };
  }
  return fetchUsage(endpoint, provider, key, signal, accountId);
}

function limitEndpoint(provider: string): string | undefined {
  const endpoints: Record<string, string> = {
    'openai-codex': 'https://chatgpt.com/backend-api/wham/usage',
    'opencode-go': 'https://opencode.ai/zen/go/v1/usage',
    'deepseek-official': 'https://api.deepseek.com/user/balance',
    deepseek: 'https://api.deepseek.com/user/balance',
    openrouter: 'https://openrouter.ai/api/v1/key',
    anthropic: 'https://api.anthropic.com/api/oauth/usage',
    'kimi-coding': 'https://api.kimi.com/coding/v1/usages',
  };
  return endpoints[provider];
}

async function resolveApiKey(
  credentials: CredentialProvider,
  provider: string,
  resolveBuiltinApiKey?: (
    provider: string,
    record: CredentialRecord | undefined
  ) => Promise<string | undefined>
): Promise<{ key?: string; accountId?: string } | undefined> {
  const record = await credentials.readRecord(credentialKey('llm-pi-ai', provider));
  const grant = record?.kind === 'grant' ? object(record.payload) : {};
  let key = typeof grant.access === 'string' ? grant.access : undefined;
  const accountId = typeof grant.accountId === 'string' ? grant.accountId : undefined;
  if ((provider === 'openai-codex' || provider === 'anthropic') && !key) return undefined;
  if (!key) {
    if (provider === 'deepseek-official')
      return { key: (await credentials.resolve(credentialRef('DEEPSEEK_API_KEY')))?.value };
    const builtin = await resolveBuiltinApiKey?.(provider, record);
    return builtin ? { key: builtin } : undefined;
  }
  return { key, accountId };
}

async function fetchUsage(
  endpoint: string,
  provider: string,
  key: string,
  signal?: AbortSignal,
  accountId?: string
): Promise<AccountLimits> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${key}`,
    Accept: 'application/json',
    'User-Agent': 'dspi/0.1.0',
  };
  if (provider === 'openai-codex' && accountId) headers['ChatGPT-Account-Id'] = accountId;
  if (provider === 'anthropic') headers['anthropic-beta'] = 'oauth-2025-04-20';
  const request = {
    headers,
    redirect: 'error',
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
      : AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  } satisfies RequestInit;
  let response = await fetch(endpoint, request);
  if (provider === 'opencode-go' && response.status === HTTP_NOT_FOUND)
    response = await fetch('https://opencode.ai/inference/go/v1/usage', request);
  if (response.status === HTTP_FORBIDDEN || response.status === HTTP_NOT_FOUND)
    return { windows: [], unavailable: 'Account usage is not available for this credential' };
  if (!response.ok) throw new Error(`Could not read account usage (HTTP ${response.status}).`);
  return parseProviderUsage(provider, await response.json());
}
