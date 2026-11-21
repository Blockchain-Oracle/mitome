// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// Where a person's browser reads Midnight from, by the network a form lives on.

export interface MidnightNetwork {
  networkId: string;
  indexer: string;
  indexerWS: string;
}

export const NETWORKS: Record<string, MidnightNetwork> = {
  local: {
    networkId: 'undeployed',
    indexer: 'http://127.0.0.1:8088/api/v4/graphql',
    indexerWS: 'ws://127.0.0.1:8088/api/v4/graphql/ws',
  },
  preview: {
    networkId: 'preview',
    indexer: 'https://indexer.preview.midnight.network/api/v4/graphql',
    indexerWS: 'wss://indexer.preview.midnight.network/api/v4/graphql/ws',
  },
};

export const networkOf = (name: string | null | undefined): MidnightNetwork => NETWORKS[name ?? 'local'] ?? NETWORKS['local']!;
