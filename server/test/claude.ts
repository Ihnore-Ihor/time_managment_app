/** Claude для тестів: офіційний клієнт MCP, який сам реєструється, просить дозвіл і поновлює ключі. */
import { Client, StreamableHTTPClientTransport, UnauthorizedError, type VersionNegotiationMode } from "@modelcontextprotocol/client";
import type { TestServer } from "./harness.ts";

export const CLOUD = "https://claude.ai/api/mcp/auth_callback";

/** Те, що бачить і робить людина на сторінці дозволу. */
export async function allow(server: TestServer, url: URL, code: string | null, ip?: string): Promise<{ page: string; status: number; back: URL | null }> {
  const response = await server.fetch(url.pathname + url.search, {
    method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(code === null ? { answer: "no" } : { code, answer: "yes" }).toString(),
  }, ip);
  const location = response.headers.get("location");
  return { page: await response.text(), status: response.status, back: location === null ? null : new URL(location) };
}

export interface Wallet {
  redirect: string;
  info?: any;
  tokens?: any;
  verifier: string;
  asked?: URL;
  found?: any;
}

export async function connectClaude(server: TestServer, getCode: () => Promise<string>, options: { mode?: VersionNegotiationMode; redirect?: string } = {}) {
  const wallet: Wallet = { redirect: options.redirect ?? CLOUD, verifier: "" };
  const provider = {
    redirectUrl: wallet.redirect,
    clientMetadata: {
      client_name: "Claude", redirect_uris: [wallet.redirect], grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"], token_endpoint_auth_method: "none",
    },
    state: () => "state-1",
    clientInformation: () => wallet.info,
    saveClientInformation: (info: any) => { wallet.info = info; },
    tokens: () => wallet.tokens,
    saveTokens: (tokens: any) => { wallet.tokens = tokens; },
    redirectToAuthorization: (url: URL) => { wallet.asked = url; },
    saveCodeVerifier: (verifier: string) => { wallet.verifier = verifier; },
    codeVerifier: () => wallet.verifier,
    saveDiscoveryState: (found: any) => { wallet.found = found; },
    discoveryState: () => wallet.found,
  };
  const open = () => new StreamableHTTPClientTransport(new URL(`${server.base}/mcp`), { authProvider: provider });
  const fresh = () => new Client({ name: "claude-ai", version: "1" }, { versionNegotiation: { mode: options.mode ?? "auto" } });

  const first = open();
  const refused = await fresh().connect(first).then(() => null, (error: unknown) => error);
  if (!wallet.asked) throw refused ?? new Error("no sign-in was asked for");
  if (!(refused instanceof UnauthorizedError)) throw refused;
  const { back, page } = await allow(server, wallet.asked, await getCode());
  if (!back) throw new Error(page);
  await first.finishAuth(back.searchParams);

  const client = fresh();
  await client.connect(open());
  /** Відповідь дії: розібраний JSON, або рядок, коли дія відмовила. */
  const call = async (name: string, args: Record<string, unknown> = {}): Promise<any> => {
    const result = await client.callTool({ name, arguments: args });
    const { text } = (result.content as { text: string }[])[0]!;
    return result.isError ? text : JSON.parse(text);
  };
  return { client, wallet, call };
}

export type Claude = Awaited<ReturnType<typeof connectClaude>>;
