import {
  Brain,
  FileCheck2,
  Gauge,
  ShieldCheck,
  UsersRound,
} from 'lucide-react';

/**
 * Primary navigation, ordered the way an operator moves through the protocol:
 * observe the whole system, then who is acting, what protects them, what they
 * remember, and finally what can be proven about it.
 *
 * `label` is the short name used in the sidebar rail; `title` is the full
 * surface name used in the page chrome and accessible names.
 */
export const NAVIGATION_ITEMS = [
  { to: '/dashboard', label: 'Overview', title: 'Command Center', icon: Gauge, aliases: ['/overview'] },
  { to: '/identity', label: 'Identity', title: 'Agent Identity', icon: UsersRound, aliases: ['/agents', '/agent0', '/passport', '/erc8004', '/fleet'] },
  { to: '/shield', label: 'Shield', title: 'Shield Defense', icon: ShieldCheck, aliases: ['/security', '/protection', '/kernel'] },
  { to: '/cortex', label: 'Memory', title: 'Cortex Memory', icon: Brain, aliases: ['/memory', '/knowledge'] },
  { to: '/intelligence', label: 'Intelligence', title: 'AIS & Evidence', icon: FileCheck2, aliases: ['/ais', '/evidence', '/records', '/proofs', '/contracts', '/activity', '/correlation'] },
];
