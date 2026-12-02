import { afterEach, describe, expect, test } from 'bun:test'

import {
  PUBLIC_ICE_SERVERS,
  resolvePeerTransport,
  type PeerToPeerPreferences
} from '@/app/collab/transport/peer-to-peer'
import {
  provideTeamPeerToPeer,
  type TeamPeerToPeerConfig
} from '@/app/collab/transport/team-server'
import { TURN_CREDENTIAL } from '@/app/collab/transport/turn-credential'
import { appCredentialServices } from '@/app/settings/credentials/app'

const NOTHING: PeerToPeerPreferences = {
  signalingURL: '',
  iceURLs: [],
  turnUsername: '',
  publicServers: false
}

const SIGNALING_URL = 'wss://design.example.test/api/collaboration/signal'
const SIGNALING_USERNAME = '1796246280.0123456789abcdef0123456789abcdef'
const SIGNALING_PASSWORD = 'f'.repeat(64)

const TEAM: TeamPeerToPeerConfig = {
  signaling: {
    urls: [SIGNALING_URL],
    username: SIGNALING_USERNAME,
    password: SIGNALING_PASSWORD
  },
  iceServers: [
    { urls: ['stun:turn.example.test:3478'] },
    {
      urls: ['turn:turn.example.test:3478?transport=udp'],
      username: '1796246280:0123456789abcdef',
      credential: 'c2lnbmVk'
    }
  ]
}

let stops: Array<() => void | Promise<void>> = []

afterEach(async () => {
  for (const stop of stops.reverse()) await stop()
  stops = []
})

function teamServer(config: TeamPeerToPeerConfig | null) {
  stops.push(provideTeamPeerToPeer(async () => config))
}

function iceURLs(servers: RTCIceServer[]): string[] {
  return servers.flatMap((server) => (Array.isArray(server.urls) ? server.urls : [server.urls]))
}

describe('where live-sharing rooms meet', () => {
  test('nowhere, when no team server, signaling server, or opt-in is set up', async () => {
    expect(await resolvePeerTransport(NOTHING)).toBeNull()
  })

  test('nowhere, when the only signaling address is not a WebSocket one', async () => {
    const preferences = { ...NOTHING, signalingURL: 'https://signal.example.test/mqtt' }
    expect(await resolvePeerTransport(preferences)).toBeNull()
  })

  test('the team server, with its credentials in the broker URL and only its ICE servers', async () => {
    teamServer(TEAM)
    const config = await resolvePeerTransport(NOTHING)
    expect(config?.source).toBe('team-server')
    const [relay] = config?.relayURLs ?? []
    const url = new URL(relay ?? '')
    expect(url.origin + url.pathname).toBe(SIGNALING_URL)
    expect(url.username).toBe(SIGNALING_USERNAME)
    expect(url.password).toBe(SIGNALING_PASSWORD)
    expect(config?.iceServers).toEqual(TEAM.iceServers)
  })

  test('the team server ahead of the person’s own signaling server and the public opt-in', async () => {
    teamServer(TEAM)
    const preferences = {
      ...NOTHING,
      signalingURL: 'wss://own.example.test/mqtt',
      publicServers: true
    }
    expect((await resolvePeerTransport(preferences))?.source).toBe('team-server')
  })

  test('the person’s own servers when the team server offers no signaling', async () => {
    teamServer({ signaling: null, iceServers: TEAM.iceServers })
    const preferences = {
      ...NOTHING,
      signalingURL: 'wss://own.example.test/mqtt',
      iceURLs: ['stun:own.example.test:3478', 'not an address']
    }
    const config = await resolvePeerTransport(preferences)
    expect(config?.source).toBe('settings')
    expect(config?.relayURLs).toEqual(['wss://own.example.test/mqtt'])
    expect(iceURLs(config?.iceServers ?? [])).toEqual([
      ...iceURLs(TEAM.iceServers),
      'stun:own.example.test:3478'
    ])
  })

  test('the person’s TURN server with the password from the credential store', async () => {
    await appCredentialServices.manager.set(TURN_CREDENTIAL, 'turn-secret')
    stops.push(() => appCredentialServices.manager.clear(TURN_CREDENTIAL))
    const config = await resolvePeerTransport({
      ...NOTHING,
      signalingURL: 'ws://lan.example.test:1883/mqtt',
      iceURLs: ['turn:own.example.test:3478'],
      turnUsername: 'ada'
    })
    expect(config?.iceServers).toEqual([
      { urls: ['turn:own.example.test:3478'], username: 'ada', credential: 'turn-secret' }
    ])
  })

  test('public brokers and servers only after the person opts in', async () => {
    const config = await resolvePeerTransport({ ...NOTHING, publicServers: true })
    expect(config?.source).toBe('public')
    // Null leaves the choice of brokers to Trystero's public defaults.
    expect(config?.relayURLs).toBeNull()
    expect(config?.iceServers).toEqual(PUBLIC_ICE_SERVERS)
  })

  test('the person’s own settings when the team server cannot be asked', async () => {
    stops.push(
      provideTeamPeerToPeer(async () => {
        throw new Error('offline')
      })
    )
    const config = await resolvePeerTransport({
      ...NOTHING,
      signalingURL: 'wss://own.example.test'
    })
    expect(config?.source).toBe('settings')
  })
})
