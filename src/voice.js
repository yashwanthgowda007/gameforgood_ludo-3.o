import { sign } from './dice.js'

export function voiceChat(socket, notify) {
  const peers = new Map()
  let stream,
    context,
    seat,
    players = [],
    generation = 0
  function remove(p) {
    const peer = peers.get(p)
    if (!peer) return
    peers.delete(p)
    peer.connection.close()
    peer.source?.disconnect()
    peer.pan?.disconnect()
    peer.audio.srcObject = null
  }
  function stop() {
    generation++
    if (stream && socket.connected) socket.emit('voice', false)
    for (const p of peers.keys()) remove(p)
    stream?.getTracks().forEach((track) => track.stop())
    stream = null
    if (context && context.state !== 'closed') context.close().catch(() => {})
    context = null
  }
  async function start() {
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection)
      return 'Voice needs HTTPS or localhost and microphone support.'
    if (!socket.connected) return 'Reconnect to the room before joining voice.'
    if (context) stop()
    const id = ++generation
    try {
      context = new AudioContext()
      await context.resume()
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      })
      if (id !== generation || !socket.connected) {
        mic.getTracks().forEach((track) => track.stop())
        return
      }
      stream = mic
      const track = mic.getAudioTracks()[0]
      if (!track) {
        stop()
        return 'No microphone track is available.'
      }
      track.onended = stop
      socket.emit('voice', true)
    } catch {
      if (id === generation) stop()
      return 'Microphone unavailable. Check the browser permission.'
    }
  }
  function send(p, data) {
    if (stream && socket.connected) socket.emit('signal', { to: p, ...data })
  }
  function peerFor(p) {
    if (peers.has(p)) return peers.get(p)
    const connection = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })
    const peer = { connection, audio: new Audio(), waiting: [] }
    peers.set(p, peer)
    for (const track of stream.getTracks()) connection.addTrack(track, stream)
    connection.onicecandidate = ({ candidate }) => {
      if (candidate && peers.get(p) === peer) send(p, { candidate })
    }
    connection.ontrack = ({ streams, track }) => {
      if (peers.get(p) !== peer || !context || track?.kind !== 'audio') return
      const remote = streams[0] ?? new MediaStream([track])
      peer.source?.disconnect()
      peer.pan?.disconnect()
      peer.audio.muted = true
      peer.audio.autoplay = true
      peer.audio.srcObject = remote
      peer.source = context.createMediaStreamSource(remote)
      peer.pan = context.createPanner()
      peer.pan.panningModel = 'HRTF'
      peer.pan.rolloffFactor = 0
      const [x, z] = sign[p]
      peer.pan.positionX.value = x * 1.7
      peer.pan.positionZ.value = z
      peer.source.connect(peer.pan).connect(context.destination)
    }
    connection.onconnectionstatechange = () => {
      if (connection.connectionState === 'failed')
        notify('Voice connection failed. Rejoin voice to retry.')
    }
    return peer
  }
  async function describe(p, peer) {
    await peer.connection.setLocalDescription()
    if (peers.get(p) === peer) send(p, { description: peer.connection.localDescription })
  }
  async function offer(p) {
    try {
      await describe(p, peerFor(p))
    } catch {
      notify('Voice connection interrupted.')
    }
  }
  socket.on('signal', async ({ from, description, candidate }) => {
    if (!stream || !players[from]?.voice) return
    let peer
    try {
      peer = peerFor(from)
      const pc = peer.connection
      if (description) {
        await pc.setRemoteDescription(description)
        for (const item of peer.waiting.splice(0)) await pc.addIceCandidate(item)
        if (description.type === 'offer') await describe(from, peer)
      } else if (candidate) {
        if (pc.remoteDescription) await pc.addIceCandidate(candidate)
        else peer.waiting.push(candidate)
      }
    } catch {
      if (peers.get(from) === peer) notify('Unable to connect voice. Rejoin to retry.')
    }
  })
  function sync(roster, me) {
    seat = me
    players = roster
    if (!stream) return
    players.forEach((user, p) => {
      if (!user.voice) return remove(p)
      if (players[seat]?.voice && seat < p && !peers.has(p)) offer(p)
    })
  }
  socket.on('disconnect', stop)
  return {
    sync,
    start,
    stop,
    get active() {
      return !!stream
    },
    get muted() {
      return !stream?.getAudioTracks()[0]?.enabled
    },
    toggle() {
      const track = stream?.getAudioTracks()[0]
      if (track) track.enabled = !track.enabled
    },
  }
}
