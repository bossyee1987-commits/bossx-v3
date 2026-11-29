export type LogLevel = 'info' | 'success' | 'warning' | 'error';

export type LogFilter = 'all' | LogLevel;

export interface EngineLogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  message: string;
}

export type AccessKeyStatus = 'unused' | 'redeemed';

export interface AccessKeyItem {
  id: string;
  code: string;
  stakeAmount: number;
  fee: number;
  status: AccessKeyStatus;
  createdAt: string;
  redeemedAt?: string;
}

export interface DailyActivationRecord {
  id: string;
  dateKey: string;
  activatedAtMs: number;
  activatedAtText: string;
  isFirstEver: boolean;
  delaySeconds: number;
  estimatedMissedReward: number;
}

export interface ClaimRecord {
  id: string;
  amount: number;
  claimedAtMs: number;
  claimedAtText: string;
}

export interface AgentTelemetryPayload {
  ownerName: string;
  ownerUid: string;
  currentTimeText: string;
  bossxBalance: number;
  usdtBalance: number;
  accessKey: {
    code: string;
    stakeAmount: number;
    fee: number;
    status: AccessKeyStatus;
    purchasedAt: string;
    redeemedAt: string | null;
  } | null;
  activeKeyCode: string | null;
  activeStakeAmount: number;
  rewardPerSecond: number;
  rewardPerMinute: number;
  isRunning: boolean;
  hasStarted: boolean;
  firstPowerOnAtText: string | null;
  remainingSeconds: number;
  sessionReward: number;
  pendingReward: number;
  autoClaimSeconds: number;
  autoClaimCount: number;
  totalAutoClaimed: number;
  lastStoppedAtText: string | null;
  currentDelaySeconds: number;
  currentDelayFormatted: string;
  currentMissedReward: number;
  disciplineMetrics: {
    contractElapsedSeconds: number;
    activeValidationSeconds: number;
    totalDelaySeconds: number;
    efficiencyPercent: number;
    totalMissedReward: number;
    projectedEndReward: number;
    maxTheoreticalReward: number;
  };
  dailyPerformance: {
    totalActivations: number;
    onTimeCount: number;
    lateCount: number;
    bestDay: {
      dateKey: string;
      activatedAtText: string;
      delayFormatted: string;
    } | null;
    worstDay: {
      dateKey: string;
      activatedAtText: string;
      delaySeconds: number;
      delayFormatted: string;
      estimatedMissedReward: number;
    } | null;
  };
  dailyActivations: {
    dateKey: string;
    activatedAtText: string;
    isFirstEver: boolean;
    delaySeconds: number;
    delayFormatted: string;
    estimatedMissedReward: number;
  }[];
  claimHistory: {
    amount: number;
    claimedAtText: string;
  }[];
  totalClaimedAmount: number;
}
