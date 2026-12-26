import type { AppConfig, AutonomyMetrics, CaseSummary } from '@onboarding/shared';
import { useCallback, useEffect, useState } from 'react';
import { api, messageOf } from '../api';

/** Data shared by every page: server settings, the case list and the autonomy metrics. */
export function useWorkspace() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [cases, setCases] = useState<CaseSummary[] | null>(null);
  const [metrics, setMetrics] = useState<AutonomyMetrics | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [nextConfig, nextCases, nextMetrics] = await Promise.all([api.config(), api.cases(), api.metrics()]);
      setConfig(nextConfig);
      setCases(nextCases);
      setMetrics(nextMetrics);
      setError(null);
    } catch (failure) {
      setError(messageOf(failure));
    }
  }, []);

  useEffect(() => void refresh(), [refresh]);
  return { config, cases, metrics, error, refresh };
}
