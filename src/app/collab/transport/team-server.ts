/*
 * Forevector: the signaling and STUN/TURN servers a team server hands out for peer-to-peer rooms.
 * Cloud provides them once it starts (`startCloud`), so live sharing never imports Cloud and a
 * build without Cloud simply has none.
 */

/** What a team server says rooms meet through, with credentials that expire. */
export type TeamPeerToPeerConfig = {
  signaling: { urls: string[]; username?: string; password?: string } | null
  iceServers: RTCIceServer[]
}

type TeamPeerToPeerProvider = () => Promise<TeamPeerToPeerConfig | null>

let provider: TeamPeerToPeerProvider | null = null

/** Sets where the team server's settings come from; returns what undoes it. */
export function provideTeamPeerToPeer(next: TeamPeerToPeerProvider): () => void {
  provider = next
  return () => {
    if (provider === next) provider = null
  }
}

/** The signed-in team server's peer-to-peer settings, or null without one. */
export async function teamPeerToPeer(): Promise<TeamPeerToPeerConfig | null> {
  if (!provider) return null
  try {
    return await provider()
  } catch {
    return null
  }
}
