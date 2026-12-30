import type { DetailStream } from '../../core/detail'

export type ActorPart = 'mid' | 'near' | 'color' | 'normal' | 'poses' | 'soles'

export function actorPath(name: string, part: ActorPart) {
  return 'crowds/' + name + '/' + part + (part === 'color' || part === 'normal' ? '.webp' : '.bin')
}

// Pedestrians and commuters share reads. Consumers that re-rig the mesh
// must copy its bytes before mutating the attributes backed by these views.
export async function readActorPart(name: string, part: ActorPart, signal: AbortSignal, stream?: DetailStream) {
  signal.throwIfAborted()
  const url = (import.meta.env?.BASE_URL ?? '/') + actorPath(name, part)
  const bytes = await (stream ? stream.read(url) : fetch(url, {signal}).then(response => {
    if (!response.ok) throw Error('Missing ' + url + ' (' + response.status + ')')
    return response.arrayBuffer()
  }))
  signal.throwIfAborted()
  return new Uint8Array(bytes)
}

export async function readWalker(name: string, low: boolean, signal: AbortSignal, stream?: DetailStream) {
  const read = (part: ActorPart) => readActorPart(name, part, signal, stream)
  const [mid, poses, soles, color, near, normal] = await Promise.all([
    read('mid'), read('poses'), read('soles'), read('color'),
    low ? undefined : read('near'), low ? undefined : read('normal'),
  ])
  if (poses.byteLength !== 69 * 288 * 2 || soles.byteLength !== 69 * 6 * 4)
    throw Error('Invalid pose data for ' + name)
  return {mid, poses, soles, color, near, normal}
}

export async function readRider(low: boolean, signal: AbortSignal, stream?: DetailStream) {
  const [mesh, color] = await Promise.all([
    readActorPart('man-in-t-shirt', low ? 'mid' : 'near', signal, stream),
    readActorPart('man-in-t-shirt', 'color', signal, stream),
  ])
  // Fitting the hands and shoes writes into normals and skin weights.
  return {mesh: mesh.slice(), color}
}
