import {
  type AutonomyMode,
  type CaseDetail,
  type FaultInjection,
  FINAL_CASE_STATUSES,
  type RunDetail,
} from '@onboarding/shared';
import { useCallback, useEffect, useState } from 'react';
import { api, messageOf } from '../api';

const POLL_MS = 600;

/** Loads one case, follows its selected review until it stops moving, and starts new reviews. */
export function useCaseReview(caseId: string, onChanged: () => Promise<void>) {
  const [detail, setDetail] = useState<CaseDetail | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [run, setRun] = useState<RunDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await api.case(caseId);
      setDetail(next);
      setRunId((current) => current ?? next.runs[0]?.id ?? null);
      setError(null);
    } catch (failure) {
      setError(messageOf(failure));
    }
  }, [caseId]);

  const refreshAll = useCallback(async () => {
    await Promise.all([load(), onChanged()]);
  }, [load, onChanged]);

  useEffect(() => void load(), [load]);

  // A failed poll is retried more slowly instead of ending the page.
  useEffect(() => {
    if (!runId) return;
    let cancelled = false;
    let timer: number | undefined;
    let wasRunning = false;
    const poll = async () => {
      try {
        const next = await api.run(runId);
        if (cancelled) return;
        setRun(next);
        setError(null);
        if (next.status === 'running') {
          wasRunning = true;
          timer = window.setTimeout(poll, POLL_MS);
        } else if (wasRunning) {
          await refreshAll();
        }
      } catch (failure) {
        if (cancelled) return;
        setError(messageOf(failure));
        timer = window.setTimeout(poll, POLL_MS * 5);
      }
    };
    void poll();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [runId, refreshAll]);

  return {
    detail,
    run,
    runId,
    error,
    isFinal: detail !== null && FINAL_CASE_STATUSES.includes(detail.status),
    isRunning: detail?.status === 'in_review' || run?.status === 'running',
    selectRun: setRunId,
    async startRun(autonomyMode: AutonomyMode, fault: FaultInjection | null) {
      const started = await api.startRun(caseId, { autonomyMode, ...(fault ? { fault } : {}) });
      setRun(null);
      setRunId(started.runId);
      await refreshAll();
    },
    async acceptDecision(next: RunDetail) {
      setRun(next);
      await refreshAll();
    },
  };
}
export type CaseReview = ReturnType<typeof useCaseReview>;
