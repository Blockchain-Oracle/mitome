// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// Where a person's browser reads Midnight from, by the network a form lives on,
// and how each network is named and looked up on a public explorer.

export interface MidnightNetwork {
  networkId: string;
  /** What people read: "Midnight Preview". */
  label: string;
  /** Beside a form's status, or as a choice: "Preview". */
  short: string;
  indexer: string;
  indexerWS: string;
  /** A public explorer page for a contract, when the network has one. */
  explorer?: (contractAddress: string) => string;
}

const API_URL = (import.meta.env['VITE_API_URL'] as string | undefined) ?? 'http://localhost:8787';
// Preview: the 1AM explorer. Preprod: Midnight Explorer, since 1AM's Preprod pages still
// read the Midnight-hosted Preprod indexer, which was retired in October 2026.
const oneAm = (network: string) => (address: string) => `https://explorer.1am.xyz/contract/${address}?network=${network}`;
const midnightExplorer = (host: string) => (address: string) => `https://${host}/contracts/0x${address}`;

export const NETWORKS: Record<string, MidnightNetwork> = {
  local: {
    networkId: 'undeployed',
    label: 'Midnight (local network)',
    short: 'Local',
    indexer: 'http://127.0.0.1:8088/api/v4/graphql',
    indexerWS: 'ws://127.0.0.1:8088/api/v4/graphql/ws',
  },
  preview: {
    networkId: 'preview',
    label: 'Midnight Preview',
    short: 'Preview',
    indexer: 'https://indexer.preview.midnight.network/api/v4/graphql',
    indexerWS: 'wss://indexer.preview.midnight.network/api/v4/graphql/ws',
    explorer: oneAm('preview'),
  },
  // Preprod's indexer is only served by Blockfrost, whose key stays on Mitome's
  // server: browsers read it through the API's read-only window, which passes on
  // queries about Mitome forms and nothing else. Nothing here subscribes, so the
  // WebSocket URL is never opened.
  preprod: {
    networkId: 'preprod',
    label: 'Midnight Preprod',
    short: 'Preprod',
    indexer: `${API_URL}/api/public/indexer/preprod`,
    indexerWS: `${API_URL.replace(/^http/, 'ws')}/api/public/indexer/preprod`,
    explorer: midnightExplorer('preprod.midnightexplorer.com'),
  },
};

export const networkOf = (name: string | null | undefined): MidnightNetwork => NETWORKS[name ?? 'local'] ?? NETWORKS['local']!;

/** One line about each network an owner can publish to. */
export const NETWORK_HINTS: Record<string, string> = {
  preview: 'Midnight’s public network for new apps',
  preprod: 'Midnight’s last stop before mainnet',
  local: 'A Midnight network on this computer',
};
