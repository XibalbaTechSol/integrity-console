// On-chain XNS step for the agent onboarding wizard.
//
// XibalbaNameService.register() only accepts a caller that AgentRegistry already
// knows as a registered agent's SovereignAgent (see XibalbaNameService.sol). So
// the browser wallet never calls XNS directly: it calls execute() on the agent's
// SovereignAgent, which is the acting identity. The connected wallet must be
// that SovereignAgent's controller.
import { ethers } from 'ethers';
import { oracle } from './oracle';
import { BASE_SEPOLIA_CHAIN_ID, XNS_ADDRESS } from '../constants';

export const XNS_ABI = [
  'function register(string handle) returns (bytes32 id)',
  'function handleExists(string handle) view returns (bool)',
  'function resolve(string handle) view returns (address sovereignAgent)',
  'function primaryHandle(address sovereignAgent) view returns (string)',
  'function setPrimaryHandle(string handle)',
] as const;

export const SOVEREIGN_AGENT_ABI = [
  'function controller() view returns (address)',
  'function execute(address target, uint256 value, bytes data) returns (bytes)',
] as const;

/** Solidity custom errors, decoded to what the operator can do about them. */
const XNS_ERRORS: Record<string, string> = {
  NotRegisteredAgent:
    "This agent's SovereignAgent is not registered in AgentRegistry yet. Finish the on-chain record step first.",
  HandleAlreadyRegistered: 'That handle is already registered on-chain. Pick another.',
  NotHandleOwner: 'This handle belongs to a different SovereignAgent.',
  EmptyHandle: 'Enter a handle first.',
};

function describeXnsError(err: unknown): string {
  const text = String((err as { shortMessage?: string; message?: string })?.shortMessage ?? (err as { message?: string })?.message ?? err);
  for (const [name, hint] of Object.entries(XNS_ERRORS)) {
    if (text.includes(name)) return hint;
  }
  return text;
}

export interface XnsOnchainResult {
  txHash: string;
  sovereignAgent: string;
  handle: string;
}

/**
 * Register `handle` on-chain by executing XNS.register through the agent's
 * SovereignAgent. Reads the actor from the Oracle (never from the wallet), so a
 * wallet connected to the wrong agent fails before any gas is spent.
 */
export async function registerXnsOnchain(input: {
  did: string;
  handle: string;
  xnsAddress?: string;
  onStatus?: (status: string) => void;
}): Promise<XnsOnchainResult> {
  const handle = input.handle.trim().toLowerCase();
  if (!handle) throw new Error('Enter a handle first.');
  const xnsAddress = input.xnsAddress || XNS_ADDRESS;
  if (!xnsAddress) throw new Error('XibalbaNameService is not configured for this network.');
  if (typeof window === 'undefined' || !(window as any).ethereum) {
    throw new Error('No Web3 browser wallet detected (MetaMask or Coinbase Wallet required).');
  }

  input.onStatus?.('Resolving the agent’s SovereignAgent from the Oracle…');
  const sovereignAgent = await oracle.resolveSovereignAgent(input.did);

  const provider = new ethers.BrowserProvider((window as any).ethereum);
  const { chainId } = await provider.getNetwork();
  if (Number(chainId) !== Number(BASE_SEPOLIA_CHAIN_ID)) {
    throw new Error(`Switch the wallet to chain ${BASE_SEPOLIA_CHAIN_ID} first.`);
  }
  const signer = await provider.getSigner();
  const wallet = await signer.getAddress();

  const sovereign = new ethers.Contract(sovereignAgent, SOVEREIGN_AGENT_ABI, provider);
  let controller: string;
  try {
    controller = await sovereign.controller();
  } catch {
    throw new Error(`Could not read the controller of SovereignAgent ${sovereignAgent}.`);
  }
  if (controller.toLowerCase() !== wallet.toLowerCase()) {
    throw new Error(
      `The connected wallet ${wallet} is not the controller of ${sovereignAgent} (controller is ${controller}). Connect the controller wallet and retry.`,
    );
  }

  const xns = new ethers.Contract(xnsAddress, XNS_ABI, provider);
  if (await xns.handleExists(handle)) {
    throw new Error(`XNS handle "${handle}" is already registered on-chain.`);
  }

  input.onStatus?.(`Claiming "${handle}" on-chain through ${sovereignAgent}…`);
  const data = xns.interface.encodeFunctionData('register', [handle]);
  const tx = await (sovereign.connect(signer) as ethers.Contract).execute(xnsAddress, 0, data);
  input.onStatus?.(`Transaction submitted: ${tx.hash}. Awaiting confirmation…`);
  try {
    await tx.wait();
  } catch (err) {
    throw new Error(describeXnsError(err));
  }
  return { txHash: tx.hash, sovereignAgent, handle };
}
