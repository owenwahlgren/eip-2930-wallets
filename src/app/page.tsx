"use client";

import { useEffect, useState } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { encodeFunctionData, parseGwei, type Hex } from "viem";
import { useTheme } from "./providers";

const COUNTER_ADDRESS = process.env
  .NEXT_PUBLIC_COUNTER_ADDRESS as `0x${string}`;

const COUNTER_ABI = [
  {
    type: "function" as const,
    name: "increment",
    inputs: [],
    outputs: [],
    stateMutability: "nonpayable" as const,
  },
] as const;

const INCREMENT_DATA = encodeFunctionData({
  abi: COUNTER_ABI,
  functionName: "increment",
});

const SLOT_0 =
  "0x0000000000000000000000000000000000000000000000000000000000000000" as Hex;

type TxResult = {
  wallet: string;
  hash: Hex;
  onChainType: string;
  accessListPresent: boolean;
  verdict: "PRESERVED" | "DROPPED";
  timestamp: number;
};

export default function Home() {
  const { theme, toggle } = useTheme();
  const { address, connector } = useAccount();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();

  const [results, setResults] = useState<TxResult[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = localStorage.getItem("eip2930-results");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<string>("");
  const [error, setError] = useState<string>("");

  useEffect(() => {
    localStorage.setItem("eip2930-results", JSON.stringify(results));
  }, [results]);

  async function handleSend() {
    if (!address || !publicClient || !connector || !walletClient) return;
    setError("");
    setSending(true);
    setStatus("Sending transaction...");

    try {
      const hash = await walletClient.sendTransaction({
        to: COUNTER_ADDRESS,
        data: INCREMENT_DATA,
        gasPrice: parseGwei("30"),
        accessList: [
          {
            address: COUNTER_ADDRESS,
            storageKeys: [SLOT_0],
          },
        ],
      });

      setStatus(`Tx sent: ${hash.slice(0, 10)}... waiting for confirmation`);

      await publicClient.waitForTransactionReceipt({ hash });
      setStatus("Fetching on-chain transaction data...");

      const tx = await publicClient.getTransaction({ hash });

      const onChainType = tx.type ?? "unknown";
      const accessListPresent =
        "accessList" in tx &&
        Array.isArray(tx.accessList) &&
        tx.accessList.length > 0;
      const verdict: TxResult["verdict"] = accessListPresent
        ? "PRESERVED"
        : "DROPPED";

      setResults((prev) => [
        {
          wallet: connector.name ?? "Unknown",
          hash,
          onChainType,
          accessListPresent,
          verdict,
          timestamp: Date.now(),
        },
        ...prev,
      ]);
      setStatus("");
    } catch (err: unknown) {
      console.error("Transaction error:", err);
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err !== null
            ? JSON.stringify(err, null, 2)
            : String(err);
      setError(msg);
      setStatus("");
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="shell">
      <div className="top-bar">
        <div className="header">
          <h1>EIP-2930 Access List Demo</h1>
          <p>
            Connect different wallets, send the same transaction, see which
            ones preserve the access list on-chain.
          </p>
        </div>
        <button className="theme-toggle" onClick={toggle}>
          {theme === "dark" ? "light" : "dark"}
        </button>
      </div>

      <div className="connect-area">
        <ConnectButton />
      </div>

      {address && (
        <>
          <div className="session">
            <div>
              <span className="label">wallet </span>
              <span className="value">
                <strong>{connector?.name}</strong>
              </span>
            </div>
            <div>
              <span className="label">account </span>
              <span className="addr">{address}</span>
            </div>
            <div>
              <span className="label">contract </span>
              <span className="addr">{COUNTER_ADDRESS}</span>
            </div>
          </div>

          <button
            className="send-btn"
            onClick={handleSend}
            disabled={sending}
          >
            {sending ? "sending..." : "send increment() with accessList"}
          </button>
        </>
      )}

      {status && <div className="status">{status}</div>}

      {error && <div className="error">{error}</div>}

      {results.length > 0 && (
        <div className="results">
          <div className="results-header">
            <h2>Results</h2>
            <button
              className="clear-btn"
              onClick={() => setResults([])}
            >
              clear
            </button>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table className="results-table">
              <thead>
                <tr>
                  <th>Wallet</th>
                  <th>Tx</th>
                  <th>Type</th>
                  <th>AccessList</th>
                  <th>Verdict</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.hash}>
                    <td className="wallet-name">{r.wallet}</td>
                    <td>
                      <a
                        className="tx-link"
                        href={`https://testnet.snowtrace.io/tx/${r.hash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {r.hash.slice(0, 10)}...{r.hash.slice(-6)}
                      </a>
                    </td>
                    <td className="type-cell">{r.onChainType}</td>
                    <td>{r.accessListPresent ? "yes" : "no"}</td>
                    <td
                      className={
                        r.verdict === "PRESERVED"
                          ? "verdict-preserved"
                          : "verdict-dropped"
                      }
                    >
                      {r.verdict}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="info-box">
        <strong>How it works</strong> &mdash; we send a transaction with an{" "}
        <code>accessList</code> attached. After it mines, we call{" "}
        <code>eth_getTransactionByHash</code> and check if the{" "}
        <code>accessList</code> is still there. Some wallets silently strip it.
      </div>

      <div className="code-block">
        <div className="code-header">Counter.sol</div>
        <pre>{`// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract Counter {
    uint256 public count; // slot 0

    function increment() external {
        count += 1;
    }
}`}</pre>
      </div>

      <div className="code-block">
        <div className="code-header">transaction params</div>
        <pre>{`{
  to: "${COUNTER_ADDRESS}",
  data: encodeFunctionData({ abi, functionName: "increment" }),
  gasPrice: parseGwei("30"),
  accessList: [{
    address: "${COUNTER_ADDRESS}",
    storageKeys: ["0x${"0".repeat(64)}"]  // slot 0
  }]
}`}</pre>
      </div>

      <div className="footer">
        <span>Avalanche Fuji (43113)</span>
        <span className="sep">/</span>
        <a
          href="https://build.avax.network/console/primary-network/faucet"
          target="_blank"
          rel="noopener noreferrer"
        >
          faucet
        </a>
        <span className="sep">/</span>
        <code>
          cast tx &lt;hash&gt; --rpc-url
          https://api.avax-test.network/ext/bc/C/rpc
        </code>
      </div>
    </main>
  );
}
