"use client";

import useSWR, { SWRConfiguration } from "swr";

const fetcher = (url: string) => fetch(url, { credentials: "include" }).then((res) => res.json());

export function useAdminData<T>(endpoint: string, config?: SWRConfiguration) {
  const { data, error, isLoading, mutate } = useSWR<T>(
    endpoint,
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: true,
      // Use SWR's default deduping window (2s): navigating during navigation
      // storms previously re-fired a network request on every mount because
      // dedupingInterval was explicitly 0. Cached data still renders instantly
      // and revalidation still happens on mount when the window expires.
      ...config,
    }
  );

  return {
    data,
    isLoading,
    isError: error,
    mutate,
  };
}