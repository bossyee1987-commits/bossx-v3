import {Gift, KeyRound, Layers, Lock, Wallet} from 'lucide-react';
import {useEffect, useState, type FormEvent} from 'react';
import type {EngineLogEntry} from '../types/masternode';
import type {NavMenuId} from '../types/navigation';
import {BossXLogoMark} from './BossXLogo';
import {CipherWheel} from './CipherWheel';
import {EngineLogPanel} from './EngineLogPanel';
import {ValidatorInfoPanel} from './ValidatorInfoPanel';

interface DashboardViewProps {
  activeKeyCode: string | null;
  activeStakeAmount: number;
  rewardPerSecond: number;
  isRunning: boolean;
  hasStarted: boolean;
  remainingSeconds: number;
  sessionReward: number;
  pendingReward: number;
  autoClaimSeconds: number;
  usdtBalance: number;
  bossxBalance: number;
  logs: EngineLogEntry[];
  onRedeemKey: (code: string) => {ok: boolean; message: string};
  onToggleRunning: () => void;
  onClaimToWallet: () => void;
  onResetState: () => void;
  onClearLogs: () => void;
  onNavigate: (menu: NavMenuId) => void;
}

function formatDuration(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  return [hours, minutes, seconds].map((v) => String(v).padStart(2, '0')).join(':');
}

function getSecondsUntilNextSixAm(now: Date): number {
  const currentSecOfDay =
    now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const sixAmSec = 6 * 3600;
  if (currentSecOfDay === sixAmSec) return 0;
  if (currentSecOfDay < sixAmSec) return sixAmSec - currentSecOfDay;
  return 24 * 3600 - currentSecOfDay + sixAmSec;
}

export function DashboardView({
  activeKeyCode,
  activeStakeAmount,
  rewardPerSecond,
  isRunning,
  hasStarted,
  remainingSeconds,
  sessionReward,
  pendingReward,
  autoClaimSeconds,
  usdtBalance,
  bossxBalance,
  logs,
  onRedeemKey,
  onToggleRunning,
  onClaimToWallet,
  onResetState,
  onClearLogs,
  onNavigate,
}: DashboardViewProps) {
  const [keyInput, setKeyInput] = useState('');
  const [secondsUntilSixAm, setSecondsUntilSixAm] = useState<number>(() =>
    getSecondsUntilNextSixAm(new Date())
  );
  const [redeemFeedback, setRedeemFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    const updateClock = () => {
      setSecondsUntilSixAm(getSecondsUntilNextSixAm(new Date()));
    };
    const timer = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = onRedeemKey(keyInput);
    if (result.ok) {
      setRedeemFeedback({type: 'success', text: result.message});
      setKeyInput('');
    } else {
      setRedeemFeedback({type: 'error', text: result.message});
    }
  };

  return (
    <div className="space-y-5">
      <section
        aria-label="Dashboard Masternode BossX"
        className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4 items-stretch"
      >
        {/* 1. Redeem Access Key */}
        <article className="flex flex-col justify-between rounded-2xl border border-slate-200/85 bg-white p-6 dark:border-[#1E293B] dark:bg-[#0B1221]">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              Redeem Access Key
            </h2>
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-cyan-500/25 bg-cyan-500/10 text-cyan-700 dark:border-[#22D3EE]/30 dark:bg-[#22D3EE]/10 dark:text-[#22D3EE]"
            >
              <KeyRound className="h-4 w-4" />
            </span>
          </div>

          <div className="my-6 flex-1 flex flex-col justify-center">
            {activeKeyCode ? (
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-4 py-3.5 dark:border-white/[0.07] dark:bg-[#0F192E]">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Access Key Terpasang
                </p>
                <p className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums truncate">
                  {activeKeyCode}
                </p>
                <p className="mt-2 font-mono text-[11px] text-emerald-700 dark:text-[#22C55E] tabular-nums">
                  Stake {activeStakeAmount.toFixed(2)} BossX · +{rewardPerSecond.toFixed(8)}/dtk
                </p>
              </div>
            ) : null}

            {redeemFeedback && (
              <p
                role="status"
                className={`mt-3 text-xs leading-relaxed ${
                  redeemFeedback.type === 'success'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {redeemFeedback.text}
              </p>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label htmlFor="redeem-key-input" className="sr-only">
                Redeem Key
              </label>
              <input
                id="redeem-key-input"
                type="text"
                value={keyInput}
                onChange={(e) => {
                  setKeyInput(e.target.value.toUpperCase());
                  if (redeemFeedback) setRedeemFeedback(null);
                }}
                placeholder="REDEEM KEY"
                autoComplete="off"
                className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 font-mono text-xs font-medium tracking-wider text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:outline-none dark:border-[#25334D] dark:bg-[#0E172A] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#00E5FF] transition-colors duration-150"
              />
            </div>

            <button
              type="submit"
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-700 dark:bg-[#00E5FF] dark:text-slate-950 dark:hover:bg-[#3CEBFF] transition-colors duration-150 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00E5FF]"
            >
              <Lock className="h-4 w-4" />
              <span>Redeem Now</span>
            </button>

            <p className="pt-1 text-center text-xs text-slate-500 dark:text-slate-400">
              Beli di menu{' '}
              <button
                type="button"
                onClick={() => onNavigate('accesskey')}
                className="font-medium text-cyan-700 hover:underline dark:text-[#22D3EE] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22D3EE]"
              >
                &ldquo;Access Key&rdquo;
              </button>
            </p>
          </form>
        </article>

        {/* 2. Access Key Running */}
        <article className="flex flex-col justify-between rounded-2xl border border-slate-200/85 bg-white p-6 dark:border-[#1E293B] dark:bg-[#0B1221]">
          <div>
            <div className="flex items-center gap-2.5 pb-4 border-b border-slate-200/80 dark:border-white/[0.08]">
              <Layers
                className="h-4 w-4 shrink-0 text-[#9A7426] dark:text-[#F59E0B]"
                strokeWidth={2.1}
              />
              <h2 className="font-display text-base font-semibold tracking-tight text-[#9A7426] dark:text-[#F59E0B] whitespace-nowrap">
                Access Key Running
              </h2>
            </div>

            <div className="mt-4 flex items-center justify-between gap-3">
              <span className="font-mono text-sm font-semibold text-emerald-600 dark:text-[#22C55E] tabular-nums whitespace-nowrap">
                {sessionReward.toFixed(8)} BossX
              </span>
              <span
                title="Sisa waktu menuju Auto-Stop pukul 06:00:00"
                className="font-mono text-sm font-semibold text-cyan-700 dark:text-[#22D3EE] tabular-nums whitespace-nowrap"
              >
                {formatDuration(secondsUntilSixAm)}
              </span>
            </div>
          </div>

          <div className="my-auto flex items-center justify-center">
            <CipherWheel isRunning={isRunning} onToggle={onToggleRunning} />
          </div>
        </article>

        {/* 3. Reward Validasi */}
        <article className="flex flex-col justify-between rounded-2xl border border-slate-200/85 bg-white p-6 dark:border-[#1E293B] dark:bg-[#0B1221]">
          <div>
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
                Reward Validasi
              </h2>
              <Gift
                className="h-4 w-4 shrink-0 text-cyan-600 dark:text-[#22D3EE]"
                strokeWidth={2}
              />
            </div>

            <p className="mt-5 font-mono text-xl font-semibold text-emerald-600 dark:text-[#22C55E] tabular-nums">
              {pendingReward.toFixed(8)} BossX
            </p>
          </div>

          <div className="mt-8 space-y-3">
            <p className="font-mono text-xs font-medium text-cyan-700 dark:text-[#22D3EE] tabular-nums">
              Auto claim in: {autoClaimSeconds}s
            </p>

            <button
              type="button"
              onClick={onClaimToWallet}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-700 dark:bg-[#00E5FF] dark:text-slate-950 dark:hover:bg-[#3CEBFF] transition-colors duration-150 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00E5FF]"
            >
              <Wallet className="h-4 w-4" />
              <span>Claim to Wallet</span>
            </button>
          </div>
        </article>

        {/* 4. My Wallet Balance */}
        <article className="flex flex-col rounded-2xl border border-slate-200/85 bg-white p-6 dark:border-[#1E293B] dark:bg-[#0B1221]">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              My Wallet Balance
            </h2>
            <Wallet
              className="h-4 w-4 shrink-0 text-cyan-600 dark:text-[#22D3EE]"
              strokeWidth={2}
            />
          </div>

          <div className="mt-5 flex flex-1 flex-col gap-4">
            {/* USDT Asset Panel */}
            <div className="flex flex-1 flex-col justify-between rounded-xl border border-slate-200/85 bg-slate-50/75 p-4 dark:border-[#1F2D45] dark:bg-[#0E1729]">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    aria-hidden="true"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#26A17B] text-white"
                  >
                    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none">
                      <path
                        d="M6.5 7H17.5M12 7V17.5M7.5 11.5C7.5 12.6 9.5 13.5 12 13.5C14.5 13.5 16.5 12.6 16.5 11.5"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                  <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    USDT
                  </span>
                </div>

                <span className="text-xs font-medium text-emerald-700 dark:text-[#10B981] whitespace-nowrap shrink-0">
                  TRC20/BEP20
                </span>
              </div>

              <div className="mt-8 flex items-baseline gap-2">
                <span className="font-mono text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {usdtBalance.toFixed(2)}
                </span>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  USDT
                </span>
              </div>
            </div>

            {/* BOSSX Asset Panel */}
            <div className="flex flex-1 flex-col justify-between rounded-xl border border-slate-200/85 bg-slate-50/75 p-4 dark:border-[#1F2D45] dark:bg-[#0E1729]">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <BossXLogoMark className="h-9 w-9" roundedClassName="rounded-full" />
                  <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    BOSSX
                  </span>
                </div>

                <span className="text-xs font-medium text-emerald-700 dark:text-[#10B981] whitespace-nowrap shrink-0">
                  Internal Token
                </span>
              </div>

              <div className="mt-8 flex items-baseline gap-2">
                <span className="font-mono text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {bossxBalance.toFixed(8)}
                </span>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  BossX
                </span>
              </div>
            </div>
          </div>
        </article>
      </section>

      {/* Log Engine Masternode */}
      <EngineLogPanel
        logs={logs}
        onResetState={onResetState}
        onClearLogs={onClearLogs}
      />

      {/* Informasi Sistem BossX Validator */}
      <ValidatorInfoPanel
        isRunning={isRunning}
        hasActiveContract={Boolean(activeKeyCode)}
        hasStarted={hasStarted}
        remainingSeconds={remainingSeconds}
        activeStakeAmount={activeStakeAmount}
        rewardPerSecond={rewardPerSecond}
      />
    </div>
  );
}
