import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AccessKeyView} from './components/AccessKeyView';
import {BossXAgentPanel} from './components/BossXAgentWidget';
import {DashboardView} from './components/DashboardView';
import {Header} from './components/Header';
import {SettingsView} from './components/SettingsView';
import {Sidebar} from './components/Sidebar';
import type {
  AccessKeyItem,
  AgentTelemetryPayload,
  ClaimRecord,
  DailyActivationRecord,
  EngineLogEntry,
  LogLevel,
} from './types/masternode';
import type {NavMenuId} from './types/navigation';

const STORAGE_KEYS = {
  theme: 'bossx_theme',
  activeMenu: 'bossx_active_menu',
  nodeState: 'bossx_node_state_v4',
  logs: 'bossx_engine_logs_v4',
  accessKeys: 'bossx_access_keys_v4',
} as const;

const CONTRACT_DURATION_SECONDS = 40_000_000;
const MONTHLY_REWARD_RATE = 0.15;
const SECONDS_PER_MONTH = 30 * 24 * 3600; // 2.592.000 detik

interface NodeState {
  activeKeyCode: string | null;
  activeStakeAmount: number;
  isRunning: boolean;
  hasStarted: boolean;
  contractStartedAt: number | null;
  remainingSeconds: number;
  sessionReward: number;
  pendingReward: number;
  autoClaimSeconds: number;
  autoClaimCount: number;
  totalAutoClaimed: number;
  usdtBalance: number;
  bossxBalance: number;
  lastTickAt: number | null;
  lastStoppedAtMs: number | null;
  dailyActivations: DailyActivationRecord[];
  claimHistory: ClaimRecord[];
}

const DEFAULT_NODE_STATE: NodeState = {
  activeKeyCode: null,
  activeStakeAmount: 0,
  isRunning: false,
  hasStarted: false,
  contractStartedAt: null,
  remainingSeconds: CONTRACT_DURATION_SECONDS,
  sessionReward: 0,
  pendingReward: 0,
  autoClaimSeconds: 60,
  autoClaimCount: 0,
  totalAutoClaimed: 0,
  usdtBalance: 0,
  bossxBalance: 1000,
  lastTickAt: null,
  lastStoppedAtMs: null,
  dailyActivations: [],
  claimHistory: [],
};

function calculateRewardPerSecond(stakeAmount: number): number {
  if (!Number.isFinite(stakeAmount) || stakeAmount <= 0) return 0;
  return (stakeAmount * MONTHLY_REWARD_RATE) / SECONDS_PER_MONTH;
}

function computeContractRemainingSeconds(
  contractStartedAt: number | null,
  nowMs: number
): number {
  if (contractStartedAt === null) return CONTRACT_DURATION_SECONDS;
  const elapsed = Math.max(0, Math.floor((nowMs - contractStartedAt) / 1000));
  return Math.max(0, CONTRACT_DURATION_SECONDS - elapsed);
}

function findFirstSixAmAfter(startMs: number, endMs: number): number | null {
  const candidate = new Date(startMs);
  candidate.setHours(6, 0, 0, 0);
  if (candidate.getTime() <= startMs) {
    candidate.setDate(candidate.getDate() + 1);
  }
  const sixAmMs = candidate.getTime();
  return sixAmMs <= endMs ? sixAmMs : null;
}

function formatLogTimestamp(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`;
}

function formatDateKey(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatDelayDuration(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  if (clamped === 0) return '0 dtk (Tepat waktu)';
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} jam`);
  if (minutes > 0) parts.push(`${minutes} mnt`);
  if (seconds > 0 || parts.length === 0) parts.push(`${seconds} dtk`);
  return parts.join(' ');
}

function createLogEntry(
  level: LogLevel,
  message: string,
  atDate: Date = new Date()
): EngineLogEntry {
  return {
    id: `${atDate.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: formatLogTimestamp(atDate),
    level,
    message,
  };
}

function getInitialTheme(): 'dark' | 'light' {
  if (typeof window === 'undefined') return 'dark';
  const saved = window.localStorage.getItem(STORAGE_KEYS.theme);
  return saved === 'light' ? 'light' : 'dark';
}

function getInitialMenu(): NavMenuId {
  if (typeof window === 'undefined') return 'dashboard';
  const saved = window.localStorage.getItem(STORAGE_KEYS.activeMenu);
  if (saved === 'accesskey' || saved === 'setting') return saved;
  return 'dashboard';
}

function getInitialNodeState(): NodeState {
  if (typeof window === 'undefined') return DEFAULT_NODE_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.nodeState);
    if (!raw) return DEFAULT_NODE_STATE;
    const parsed = JSON.parse(raw) as Partial<NodeState>;
    const contractStartedAt =
      typeof parsed.contractStartedAt === 'number' ? parsed.contractStartedAt : null;
    const remainingSeconds =
      contractStartedAt !== null
        ? computeContractRemainingSeconds(contractStartedAt, Date.now())
        : typeof parsed.remainingSeconds === 'number' && parsed.remainingSeconds >= 0
          ? parsed.remainingSeconds
          : DEFAULT_NODE_STATE.remainingSeconds;

    return {
      activeKeyCode:
        typeof parsed.activeKeyCode === 'string' ? parsed.activeKeyCode : null,
      activeStakeAmount:
        typeof parsed.activeStakeAmount === 'number' && parsed.activeStakeAmount >= 0
          ? parsed.activeStakeAmount
          : 0,
      isRunning: remainingSeconds > 0 ? Boolean(parsed.isRunning) : false,
      hasStarted: Boolean(parsed.hasStarted),
      contractStartedAt,
      remainingSeconds,
      sessionReward:
        typeof parsed.sessionReward === 'number' && parsed.sessionReward >= 0
          ? parsed.sessionReward
          : 0,
      pendingReward:
        typeof parsed.pendingReward === 'number' && parsed.pendingReward >= 0
          ? parsed.pendingReward
          : 0,
      autoClaimSeconds:
        typeof parsed.autoClaimSeconds === 'number' && parsed.autoClaimSeconds > 0
          ? parsed.autoClaimSeconds
          : 60,
      autoClaimCount:
        typeof parsed.autoClaimCount === 'number' && parsed.autoClaimCount >= 0
          ? parsed.autoClaimCount
          : 0,
      totalAutoClaimed:
        typeof parsed.totalAutoClaimed === 'number' && parsed.totalAutoClaimed >= 0
          ? parsed.totalAutoClaimed
          : 0,
      usdtBalance:
        typeof parsed.usdtBalance === 'number' && parsed.usdtBalance >= 0
          ? parsed.usdtBalance
          : 0,
      bossxBalance:
        typeof parsed.bossxBalance === 'number' && parsed.bossxBalance >= 0
          ? parsed.bossxBalance
          : 1000,
      lastTickAt: typeof parsed.lastTickAt === 'number' ? parsed.lastTickAt : null,
      lastStoppedAtMs:
        typeof parsed.lastStoppedAtMs === 'number' ? parsed.lastStoppedAtMs : null,
      dailyActivations: Array.isArray(parsed.dailyActivations)
        ? parsed.dailyActivations
        : [],
      claimHistory: Array.isArray(parsed.claimHistory) ? parsed.claimHistory : [],
    };
  } catch {
    return DEFAULT_NODE_STATE;
  }
}

function getRandomHex(length: number): string {
  const chars = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function generateAccessKeyCode(length = 25): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function getInitialAccessKeys(): AccessKeyItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.accessKeys);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AccessKeyItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getInitialLogs(): EngineLogEntry[] {
  const fallback = [
    createLogEntry(
      'info',
      'BossX Masternode Validator siap · saldo virtual 1000 BossX · reward 15%/bulan (30 hari)'
    ),
    createLogEntry(
      'info',
      'Kontrak 40.000.000 detik berjalan terus sejak Power ON pertama · auto-stop harian pukul 06:00:00.'
    ),
  ];
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.logs);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as EngineLogEntry[];
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    return fallback;
  } catch {
    return fallback;
  }
}

/**
 * Advances active reward accrual & 60-second auto-claim cycle for `elapsedSeconds`.
 * Note: `remainingSeconds` is always derived continuously from `contractStartedAt`.
 */
function advanceRewardSeconds(
  prev: NodeState,
  elapsedSeconds: number
): {
  sessionReward: number;
  pendingReward: number;
  autoClaimSeconds: number;
  autoClaimedCycles: number;
  autoClaimedTotal: number;
} {
  const effectiveSeconds = Math.max(0, elapsedSeconds);
  const rewardRate = calculateRewardPerSecond(prev.activeStakeAmount);

  if (effectiveSeconds <= 0) {
    return {
      sessionReward: prev.sessionReward,
      pendingReward: prev.pendingReward,
      autoClaimSeconds: prev.autoClaimSeconds,
      autoClaimedCycles: 0,
      autoClaimedTotal: 0,
    };
  }

  let sessionReward = prev.sessionReward;
  let pendingReward = prev.pendingReward;
  let autoClaimSeconds = prev.autoClaimSeconds;
  let autoClaimedCycles = 0;
  let autoClaimedTotal = 0;

  if (effectiveSeconds < autoClaimSeconds) {
    sessionReward += effectiveSeconds * rewardRate;
    autoClaimSeconds -= effectiveSeconds;
  } else {
    const firstBatch = sessionReward + autoClaimSeconds * rewardRate;
    pendingReward += firstBatch;
    autoClaimedCycles += 1;
    autoClaimedTotal += firstBatch;

    const leftover = effectiveSeconds - autoClaimSeconds;
    const fullCycles = Math.floor(leftover / 60);
    const tailSeconds = leftover % 60;

    if (fullCycles > 0) {
      const batchAmount = fullCycles * 60 * rewardRate;
      pendingReward += batchAmount;
      autoClaimedCycles += fullCycles;
      autoClaimedTotal += batchAmount;
    }

    sessionReward = tailSeconds * rewardRate;
    autoClaimSeconds = 60 - tailSeconds;
  }

  return {
    sessionReward,
    pendingReward,
    autoClaimSeconds,
    autoClaimedCycles,
    autoClaimedTotal,
  };
}

export default function App() {
  const [activeMenu, setActiveMenu] = useState<NavMenuId>(getInitialMenu);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [agentOpen, setAgentOpen] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(getInitialTheme);
  const [nodeState, setNodeState] = useState<NodeState>(getInitialNodeState);
  const [accessKeys, setAccessKeys] = useState<AccessKeyItem[]>(getInitialAccessKeys);
  const [logs, setLogs] = useState<EngineLogEntry[]>(getInitialLogs);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const nodeStateRef = useRef(nodeState);
  nodeStateRef.current = nodeState;
  const accessKeysRef = useRef(accessKeys);
  accessKeysRef.current = accessKeys;
  const tickCountRef = useRef(0);
  const shareCountRef = useRef(1);
  const blockHeightRef = useRef(894210);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
  }, []);

  const appendLog = useCallback(
    (level: LogLevel, message: string, atDate: Date = new Date()) => {
      setLogs((prev) =>
        [...prev, createLogEntry(level, message, atDate)].slice(-120)
      );
    },
    []
  );

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem(STORAGE_KEYS.theme, theme);
  }, [theme]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.activeMenu, activeMenu);
  }, [activeMenu]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.nodeState, JSON.stringify(nodeState));
  }, [nodeState]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.logs, JSON.stringify(logs));
  }, [logs]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.accessKeys, JSON.stringify(accessKeys));
  }, [accessKeys]);

  useEffect(() => {
    if (!mobileSidebarOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileSidebarOpen]);

  /**
   * Continuous engine loop:
   * 1) Once `hasStarted` is true, `Masa Berlaku Validasi` (40.000.000s) ALWAYS counts down
   *    from `contractStartedAt` even while `isRunning` is false (e.g., missed daily activation after 06:00:00).
   * 2) Reward accrual & 60s Auto Claim ONLY run while `isRunning === true` and stop automatically at 06:00:00.
   */
  useEffect(() => {
    if (!nodeState.hasStarted || nodeState.remainingSeconds <= 0) return;

    const processTick = () => {
      const prev = nodeStateRef.current;
      if (!prev.hasStarted) return;

      const nowMs = Date.now();
      const nextRemainingSeconds = computeContractRemainingSeconds(
        prev.contractStartedAt,
        nowMs
      );
      const contractExpired = nextRemainingSeconds <= 0;

      // Case A: Node is OFF (e.g. stopped at 06:00:00 and user hasn't turned Power ON yet).
      // Contract validity STILL counts down, while rewards stay frozen at 0 accrual.
      if (!prev.isRunning) {
        if (nextRemainingSeconds !== prev.remainingSeconds) {
          setNodeState((curr) => ({
            ...curr,
            remainingSeconds: nextRemainingSeconds,
          }));
          if (contractExpired) {
            appendLog(
              'warning',
              'Masa Berlaku Validasi 40.000.000 detik telah habis · kontrak selesai.'
            );
            showToast('Masa kontrak 40.000.000 detik telah berakhir.');
          }
        }
        return;
      }

      // Case B: Node is ON (`isRunning === true`).
      const fromMs = prev.lastTickAt ?? nowMs - 1000;
      const sixAmBoundary = findFirstSixAmAfter(fromMs, nowMs);

      if (sixAmBoundary !== null) {
        const contractEndAtMs =
          prev.contractStartedAt !== null
            ? prev.contractStartedAt + CONTRACT_DURATION_SECONDS * 1000
            : sixAmBoundary;
        const effectiveStopMs = Math.min(sixAmBoundary, contractEndAtMs);
        const validSeconds = Math.max(0, Math.floor((effectiveStopMs - fromMs) / 1000));
        const accrued = advanceRewardSeconds(prev, validSeconds);
        const finalPending = accrued.pendingReward + accrued.sessionReward;

        const nextAutoClaimCount = prev.autoClaimCount + accrued.autoClaimedCycles;
        const nextTotalAutoClaimed =
          prev.totalAutoClaimed + accrued.autoClaimedTotal + accrued.sessionReward;

        setNodeState({
          ...prev,
          isRunning: false,
          remainingSeconds: nextRemainingSeconds,
          sessionReward: 0,
          pendingReward: finalPending,
          autoClaimSeconds: 60,
          autoClaimCount: nextAutoClaimCount,
          totalAutoClaimed: nextTotalAutoClaimed,
          lastTickAt: sixAmBoundary,
          lastStoppedAtMs: sixAmBoundary,
        });

        appendLog(
          'warning',
          `Auto-stop harian pukul 06:00:00 tercapai · validasi berhenti otomatis · ${accrued.sessionReward.toFixed(8)} BossX dipindah ke Reward Validasi · Masa Berlaku Validasi tetap berjalan mundur`,
          new Date(sixAmBoundary)
        );
        showToast('Validasi berhenti otomatis pukul 06:00:00. Klik Power ON lagi untuk lanjut.');
        return;
      }

      const elapsedSeconds = Math.max(0, Math.floor((nowMs - fromMs) / 1000));
      if (elapsedSeconds === 0 && !contractExpired) {
        return;
      }

      // Cap accrued reward if the 40M-second contract ended inside this interval
      const maxRewardSeconds = prev.remainingSeconds;
      const validRewardSeconds = Math.min(elapsedSeconds, maxRewardSeconds);
      const accrued = advanceRewardSeconds(prev, validRewardSeconds);
      const nextAutoClaimCount = prev.autoClaimCount + accrued.autoClaimedCycles;
      const nextTotalAutoClaimed = prev.totalAutoClaimed + accrued.autoClaimedTotal;

      setNodeState({
        ...prev,
        isRunning: !contractExpired,
        remainingSeconds: nextRemainingSeconds,
        sessionReward: contractExpired ? 0 : accrued.sessionReward,
        pendingReward: contractExpired
          ? accrued.pendingReward + accrued.sessionReward
          : accrued.pendingReward,
        autoClaimSeconds: contractExpired ? 60 : accrued.autoClaimSeconds,
        autoClaimCount: nextAutoClaimCount,
        totalAutoClaimed: nextTotalAutoClaimed,
        lastTickAt: nowMs,
      });

      if (contractExpired) {
        appendLog(
          'warning',
          'Masa Berlaku Validasi 40.000.000 detik telah habis · kontrak selesai.'
        );
        showToast('Masa kontrak 40.000.000 detik telah berakhir.');
        return;
      }

      if (accrued.autoClaimedCycles > 0) {
        const startMin = String(prev.autoClaimCount + 1).padStart(2, '0');
        const endMin = String(nextAutoClaimCount).padStart(2, '0');
        const cycleTag =
          accrued.autoClaimedCycles === 1 ? `#${endMin}` : `#${startMin}-#${endMin}`;

        appendLog(
          'success',
          `Auto-claim cycle ${cycleTag} done +${accrued.autoClaimedTotal.toFixed(8)} BossX dipindahkan ke Reward Validasi · #${nextTotalAutoClaimed.toFixed(8)} BossX`
        );
      }

      tickCountRef.current += 1;
      const tickNum = tickCountRef.current;
      const rewardRate = calculateRewardPerSecond(prev.activeStakeAmount);
      const hashrateVal = 46.2 + Math.random() * 4.5;
      const hashrate = hashrateVal.toFixed(2);
      const latency = Math.floor(14 + Math.random() * 19);

      if (tickNum % 15 === 0) {
        const acceptedTotal = Math.max(0, shareCountRef.current - 1);
        const temp = Math.floor(58 + Math.random() * 6);
        const fanRpm = Math.floor(3950 + Math.random() * 350);
        appendLog(
          'info',
          `Engine stats · avg=${hashrate} MH/s · accepted=${acceptedTotal} (100.0%) · ping=${latency}ms · temp=${temp}°C · fan=${fanRpm} RPM · pending=${accrued.pendingReward.toFixed(8)} BossX`
        );
      } else if (tickNum % 9 === 0) {
        blockHeightRef.current += 1;
        appendLog(
          'info',
          `Stratum detected new block · job=${getRandomHex(8)} · height=${blockHeightRef.current.toLocaleString('en-US')} · diff=1024 · nbits=1a03a7b4`
        );
      } else if (tickNum % 3 === 0) {
        const shareNo = String(shareCountRef.current).padStart(4, '0');
        shareCountRef.current += 1;
        appendLog(
          'success',
          `Share #${shareNo} accepted (${latency}ms) · diff=1024 · nonce=0x${getRandomHex(8)} · ${hashrate} MH/s · +${(rewardRate * 3).toFixed(8)} BossX`
        );
      }
    };

    processTick();
    const interval = window.setInterval(processTick, 1000);
    return () => window.clearInterval(interval);
  }, [nodeState.hasStarted, nodeState.isRunning, nodeState.remainingSeconds, appendLog, showToast]);

  const handleGenerateKey = useCallback(
    (
      stakeAmount: number
    ): {ok: boolean; message: string; keyItem?: AccessKeyItem} => {
      if (accessKeysRef.current.length >= 1) {
        appendLog(
          'error',
          'Pembelian Access Key ditolak · batas 1 akun hanya 1 Access Key.'
        );
        showToast('Batas 1 akun hanya 1 Access Key.');
        return {
          ok: false,
          message: 'Setiap akun hanya dapat membeli 1 Access Key.',
        };
      }

      const fee = 1;
      if (!Number.isFinite(stakeAmount) || stakeAmount < 10) {
        appendLog('error', 'Pembelian Access Key gagal · minimal stake adalah 10 BossX.');
        return {
          ok: false,
          message: 'Minimal stake untuk generate Access Key adalah 10 BossX.',
        };
      }

      const totalCost = stakeAmount + fee;
      const currentBalance = nodeStateRef.current.bossxBalance;
      if (currentBalance < totalCost) {
        appendLog(
          'error',
          `Pembelian Access Key gagal · saldo tidak cukup (butuh ${totalCost.toFixed(2)} BossX).`
        );
        return {
          ok: false,
          message: `Saldo BossX tidak cukup. Dibutuhkan ${totalCost.toFixed(2)} BossX (termasuk fee 1.00 BossX).`,
        };
      }

      const newKey: AccessKeyItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        code: generateAccessKeyCode(25),
        stakeAmount,
        fee,
        status: 'unused',
        createdAt: formatLogTimestamp(new Date()),
      };

      setNodeState((prev) => ({
        ...prev,
        bossxBalance: Math.max(0, prev.bossxBalance - totalCost),
      }));
      setAccessKeys([newKey]);

      const ratePerSec = calculateRewardPerSecond(stakeAmount);
      appendLog(
        'success',
        `Beli Access Key berhasil · code=${newKey.code} · stake=${stakeAmount.toFixed(2)} BossX · fee=1.00 BossX · rate=${ratePerSec.toFixed(8)} BossX/dtk`
      );
      showToast('Access Key 25 karakter berhasil dibeli.');
      return {
        ok: true,
        message: `Access Key berhasil dibuat dengan stake ${stakeAmount.toFixed(2)} BossX (fee 1.00 BossX).`,
        keyItem: newKey,
      };
    },
    [appendLog, showToast]
  );

  const handleRedeemKey = useCallback(
    (rawCode: string): {ok: boolean; message: string} => {
      const cleaned = rawCode.trim().toUpperCase();
      if (cleaned.length < 6) {
        appendLog(
          'error',
          'Redeem ditolak · format kode Access Key tidak valid.'
        );
        return {
          ok: false,
          message: 'Masukkan kode Access Key 25 karakter yang valid.',
        };
      }

      if (nodeStateRef.current.activeKeyCode) {
        appendLog(
          'error',
          'Redeem ditolak · akun sudah memiliki kontrak Access Key aktif.'
        );
        return {
          ok: false,
          message: 'Akun ini sudah memiliki Access Key aktif (batas 1 akun 1 key).',
        };
      }

      const existingKey = accessKeysRef.current.find(
        (item) => item.code === cleaned
      );

      if (!existingKey) {
        appendLog(
          'error',
          `Redeem ditolak · kode ${cleaned} tidak ditemukan. Beli dulu di menu Access Key.`
        );
        return {
          ok: false,
          message: 'Kode Access Key tidak ditemukan. Beli terlebih dahulu di menu Access Key.',
        };
      }

      if (existingKey.status === 'redeemed') {
        appendLog(
          'error',
          `Redeem ditolak · Access Key ${cleaned} sudah pernah digunakan (hangus).`
        );
        showToast('Access Key ini sudah pernah digunakan.');
        return {
          ok: false,
          message: 'Access Key ini sudah pernah digunakan dan telah hangus.',
        };
      }

      const nowText = formatLogTimestamp(new Date());
      setAccessKeys((prev) =>
        prev.map((item) =>
          item.id === existingKey.id
            ? {...item, status: 'redeemed', redeemedAt: nowText}
            : item
        )
      );

      setNodeState((prev) => ({
        ...prev,
        activeKeyCode: cleaned,
        activeStakeAmount: existingKey.stakeAmount,
        isRunning: false,
        hasStarted: false,
        contractStartedAt: null,
        remainingSeconds: CONTRACT_DURATION_SECONDS,
        sessionReward: 0,
        autoClaimSeconds: 60,
        autoClaimCount: 0,
        totalAutoClaimed: 0,
        lastTickAt: null,
        lastStoppedAtMs: null,
        dailyActivations: [],
      }));
      appendLog(
        'success',
        `Redeem Access Key ${cleaned} berhasil · stake=${existingKey.stakeAmount.toFixed(2)} BossX · kontrak 40.000.000 detik siap · klik Power ON`
      );
      showToast('Redeem berhasil! Klik tombol Power untuk memulai validasi.');
      return {
        ok: true,
        message: 'Redeem berhasil. Klik tombol Power pada dial untuk memulai.',
      };
    },
    [appendLog, showToast]
  );

  const handleToggleRunning = useCallback(() => {
    const prev = nodeStateRef.current;

    if (!prev.activeKeyCode) {
      appendLog(
        'warning',
        'Power ON ditunda · belum ada Access Key yang di-redeem pada akun ini.'
      );
      showToast('Redeem Access Key terlebih dahulu sebelum menyalakan Power.');
      return;
    }

    if (prev.isRunning) {
      showToast(
        'Validasi sedang berjalan dan tidak dapat dimatikan manual (Auto-stop pukul 06:00:00).'
      );
      return;
    }

    const now = new Date();
    if (now.getHours() === 6 && now.getMinutes() === 0 && now.getSeconds() === 0) {
      appendLog(
        'warning',
        'Power ON ditunda 1 detik · proses auto-stop 06:00:00 sedang berlangsung (aktifkan mulai 06:00:01).'
      );
      showToast('Auto-stop pukul 06:00:00 sedang berlangsung. Aktifkan lagi pukul 06:00:01.');
      return;
    }

    const nowMs = now.getTime();
    const currentRemaining = prev.hasStarted
      ? computeContractRemainingSeconds(prev.contractStartedAt, nowMs)
      : CONTRACT_DURATION_SECONDS;

    if (currentRemaining <= 0) {
      appendLog('error', 'Worker start aborted · masa kontrak 40.000.000 detik telah habis.');
      showToast('Durasi kontrak Access Key sudah habis.');
      return;
    }

    const isFirstStart = !prev.hasStarted;
    const rewardRate = calculateRewardPerSecond(prev.activeStakeAmount);

    let delaySeconds = 0;
    if (!isFirstStart && prev.lastStoppedAtMs !== null) {
      if (nowMs > prev.lastStoppedAtMs + 1000) {
        delaySeconds = Math.max(0, Math.floor((nowMs - prev.lastStoppedAtMs) / 1000));
      }
    }
    const estimatedMissedReward = delaySeconds * rewardRate;
    const activationRecord: DailyActivationRecord = {
      id: `${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
      dateKey: formatDateKey(now),
      activatedAtMs: nowMs,
      activatedAtText: formatLogTimestamp(now),
      isFirstEver: isFirstStart,
      delaySeconds,
      estimatedMissedReward,
    };

    setNodeState((curr) => ({
      ...curr,
      isRunning: true,
      hasStarted: true,
      contractStartedAt: curr.contractStartedAt ?? nowMs,
      remainingSeconds: currentRemaining,
      lastTickAt: nowMs,
      lastStoppedAtMs: null,
      dailyActivations: [...curr.dailyActivations, activationRecord].slice(-90),
    }));

    if (isFirstStart) {
      appendLog(
        'info',
        `Power ON pertama kali · kontrak 40.000.000 detik mulai berjalan mundur tanpa henti · rate=${rewardRate.toFixed(8)} BossX/dtk`
      );
    } else {
      const delayInfo =
        delaySeconds > 0
          ? ` · terlambat ${formatDelayDuration(delaySeconds)}`
          : ' · tepat waktu';
      appendLog(
        'info',
        `Power ON · aktivasi ulang validasi${delayInfo} · sisa kontrak ${currentRemaining.toLocaleString('id-ID')} detik · rate=${rewardRate.toFixed(8)} BossX/dtk`
      );
    }
    appendLog(
      'info',
      `Stratum connected stratum+tcp://node.bossx.io:3333 · worker=001x.validator authorized · diff=1024 · job=${getRandomHex(8)}`
    );

    showToast('Validasi Masternode BossX dimulai (berhenti otomatis pukul 06:00:00).');
  }, [appendLog, showToast]);

  const handleClaimToWallet = useCallback(() => {
    const prev = nodeStateRef.current;
    if (prev.pendingReward <= 0) {
      appendLog('warning', 'Claim dibatalkan · saldo Reward Validasi masih 0.00000000 BossX.');
      showToast('Belum ada reward validasi untuk diklaim.');
      return;
    }
    const now = new Date();
    const claimedAmount = prev.pendingReward;
    const claimEntry: ClaimRecord = {
      id: `${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`,
      amount: claimedAmount,
      claimedAtMs: now.getTime(),
      claimedAtText: formatLogTimestamp(now),
    };

    setNodeState((curr) => ({
      ...curr,
      bossxBalance: curr.bossxBalance + claimedAmount,
      pendingReward: 0,
      claimHistory: [...curr.claimHistory, claimEntry].slice(-100),
    }));
    appendLog(
      'success',
      `Claim to Wallet tx=${getRandomHex(12)} · +${claimedAmount.toFixed(8)} BossX masuk ke My Wallet Balance`
    );
    showToast(`${claimedAmount.toFixed(8)} BossX berhasil diklaim ke wallet.`);
  }, [appendLog, showToast]);

  const handleResetState = useCallback(() => {
    setNodeState(DEFAULT_NODE_STATE);
    setAccessKeys([]);
    tickCountRef.current = 0;
    shareCountRef.current = 1;
    appendLog('info', 'State berhasil direset untuk testing · saldo virtual 1000 BossX.');
    showToast('State masternode berhasil direset.');
  }, [appendLog, showToast]);

  const handleClearLogs = useCallback(() => {
    setLogs([]);
    showToast('Log engine dibersihkan.');
  }, [showToast]);

  const activeRewardPerSecond = calculateRewardPerSecond(nodeState.activeStakeAmount);

  const agentTelemetry: AgentTelemetryPayload = useMemo(() => {
    const now = new Date();
    const nowMs = now.getTime();
    const primaryKey = accessKeys[0] ?? null;

    let currentDelaySeconds = 0;
    if (
      !nodeState.isRunning &&
      nodeState.hasStarted &&
      nodeState.remainingSeconds > 0 &&
      nodeState.lastStoppedAtMs !== null
    ) {
      if (nowMs > nodeState.lastStoppedAtMs + 1000) {
        currentDelaySeconds = Math.max(
          0,
          Math.floor((nowMs - nodeState.lastStoppedAtMs) / 1000)
        );
      }
    }

    const totalClaimedAmount = nodeState.claimHistory.reduce(
      (sum, item) => sum + item.amount,
      0
    );

    const pastDelaySeconds = nodeState.dailyActivations.reduce(
      (sum, item) => sum + item.delaySeconds,
      0
    );
    const pastMissedReward = nodeState.dailyActivations.reduce(
      (sum, item) => sum + item.estimatedMissedReward,
      0
    );
    const contractElapsedSeconds = nodeState.hasStarted
      ? Math.max(0, CONTRACT_DURATION_SECONDS - nodeState.remainingSeconds)
      : 0;
    const totalDelaySeconds = pastDelaySeconds + currentDelaySeconds;
    const activeValidationSeconds = Math.max(
      0,
      contractElapsedSeconds - totalDelaySeconds
    );
    const efficiencyPercent =
      contractElapsedSeconds > 0
        ? Math.min(100, (activeValidationSeconds / contractElapsedSeconds) * 100)
        : 100;
    const currentMissedReward = currentDelaySeconds * activeRewardPerSecond;
    const totalMissedReward = pastMissedReward + currentMissedReward;
    const earnedSoFar = nodeState.totalAutoClaimed + nodeState.sessionReward;
    const projectedEndReward =
      earnedSoFar + nodeState.remainingSeconds * activeRewardPerSecond;
    const maxTheoreticalReward = CONTRACT_DURATION_SECONDS * activeRewardPerSecond;

    const totalActivations = nodeState.dailyActivations.length;
    const onTimeCount = nodeState.dailyActivations.filter(
      (item) => item.delaySeconds === 0
    ).length;
    const lateCount = totalActivations - onTimeCount;

    const sortedBest = [...nodeState.dailyActivations].sort(
      (a, b) => a.delaySeconds - b.delaySeconds || a.activatedAtMs - b.activatedAtMs
    );
    const sortedWorst = [...nodeState.dailyActivations].sort(
      (a, b) => b.delaySeconds - a.delaySeconds || b.activatedAtMs - a.activatedAtMs
    );
    const bestItem = sortedBest[0] ?? null;
    const worstItem = sortedWorst[0] ?? null;

    return {
      ownerName: 'Fery Muliawan',
      ownerUid: '001x',
      currentTimeText: formatLogTimestamp(now),
      bossxBalance: nodeState.bossxBalance,
      usdtBalance: nodeState.usdtBalance,
      accessKey: primaryKey
        ? {
            code: primaryKey.code,
            stakeAmount: primaryKey.stakeAmount,
            fee: primaryKey.fee,
            status: primaryKey.status,
            purchasedAt: primaryKey.createdAt,
            redeemedAt: primaryKey.redeemedAt ?? null,
          }
        : null,
      activeKeyCode: nodeState.activeKeyCode,
      activeStakeAmount: nodeState.activeStakeAmount,
      rewardPerSecond: activeRewardPerSecond,
      rewardPerMinute: activeRewardPerSecond * 60,
      isRunning: nodeState.isRunning,
      hasStarted: nodeState.hasStarted,
      firstPowerOnAtText:
        nodeState.contractStartedAt !== null
          ? formatLogTimestamp(new Date(nodeState.contractStartedAt))
          : null,
      remainingSeconds: nodeState.remainingSeconds,
      sessionReward: nodeState.sessionReward,
      pendingReward: nodeState.pendingReward,
      autoClaimSeconds: nodeState.autoClaimSeconds,
      autoClaimCount: nodeState.autoClaimCount,
      totalAutoClaimed: nodeState.totalAutoClaimed,
      lastStoppedAtText:
        nodeState.lastStoppedAtMs !== null
          ? formatLogTimestamp(new Date(nodeState.lastStoppedAtMs))
          : null,
      currentDelaySeconds,
      currentDelayFormatted: formatDelayDuration(currentDelaySeconds),
      currentMissedReward,
      disciplineMetrics: {
        contractElapsedSeconds,
        activeValidationSeconds,
        totalDelaySeconds,
        efficiencyPercent,
        totalMissedReward,
        projectedEndReward,
        maxTheoreticalReward,
      },
      dailyPerformance: {
        totalActivations,
        onTimeCount,
        lateCount,
        bestDay: bestItem
          ? {
              dateKey: bestItem.dateKey,
              activatedAtText: bestItem.activatedAtText,
              delayFormatted: formatDelayDuration(bestItem.delaySeconds),
            }
          : null,
        worstDay: worstItem
          ? {
              dateKey: worstItem.dateKey,
              activatedAtText: worstItem.activatedAtText,
              delaySeconds: worstItem.delaySeconds,
              delayFormatted: formatDelayDuration(worstItem.delaySeconds),
              estimatedMissedReward: worstItem.estimatedMissedReward,
            }
          : null,
      },
      dailyActivations: nodeState.dailyActivations.map((item) => ({
        dateKey: item.dateKey,
        activatedAtText: item.activatedAtText,
        isFirstEver: item.isFirstEver,
        delaySeconds: item.delaySeconds,
        delayFormatted: formatDelayDuration(item.delaySeconds),
        estimatedMissedReward: item.estimatedMissedReward,
      })),
      claimHistory: nodeState.claimHistory.map((item) => ({
        amount: item.amount,
        claimedAtText: item.claimedAtText,
      })),
      totalClaimedAmount,
    };
  }, [accessKeys, activeRewardPerSecond, nodeState]);

  const hasProactiveAlert =
    !nodeState.isRunning &&
    nodeState.hasStarted &&
    nodeState.remainingSeconds > 0 &&
    nodeState.lastStoppedAtMs !== null;

  return (
    <div className="flex min-h-screen w-full bg-[#F6F7F9] text-slate-900 dark:bg-[#080A0F] dark:text-[#F3F4F6]">
      <Sidebar
        activeMenu={activeMenu}
        onSelectMenu={setActiveMenu}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        agentOpen={agentOpen}
        onToggleAgent={() => setAgentOpen((prev) => !prev)}
        hasProactiveAlert={hasProactiveAlert}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebarCollapse={() => setSidebarCollapsed((prev) => !prev)}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          {activeMenu === 'dashboard' ? (
            <DashboardView
              activeKeyCode={nodeState.activeKeyCode}
              activeStakeAmount={nodeState.activeStakeAmount}
              rewardPerSecond={activeRewardPerSecond}
              isRunning={nodeState.isRunning}
              hasStarted={nodeState.hasStarted}
              remainingSeconds={nodeState.remainingSeconds}
              sessionReward={nodeState.sessionReward}
              pendingReward={nodeState.pendingReward}
              autoClaimSeconds={nodeState.autoClaimSeconds}
              usdtBalance={nodeState.usdtBalance}
              bossxBalance={nodeState.bossxBalance}
              logs={logs}
              onRedeemKey={handleRedeemKey}
              onToggleRunning={handleToggleRunning}
              onClaimToWallet={handleClaimToWallet}
              onResetState={handleResetState}
              onClearLogs={handleClearLogs}
              onNavigate={setActiveMenu}
            />
          ) : activeMenu === 'accesskey' ? (
            <AccessKeyView
              bossxBalance={nodeState.bossxBalance}
              accessKeys={accessKeys}
              onGenerateKey={handleGenerateKey}
              onGoToDashboard={() => setActiveMenu('dashboard')}
            />
          ) : (
            <SettingsView
              theme={theme}
              onToggleTheme={() =>
                setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
              }
              onSetTheme={setTheme}
            />
          )}
        </main>
      </div>

      <BossXAgentPanel
        isOpen={agentOpen}
        sidebarCollapsed={sidebarCollapsed}
        telemetry={agentTelemetry}
        onClose={() => setAgentOpen(false)}
      />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-5 bottom-5 z-50 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-medium text-slate-900 shadow-lg dark:border-[#25334D] dark:bg-[#0F172A] dark:text-slate-100"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
